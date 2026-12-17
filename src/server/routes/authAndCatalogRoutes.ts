import { Router } from 'express';
import { count, desc, eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  academicProgrammes,
  academicSessions,
  departments,
  faculties,
  notifications,
  researchDocuments,
  studentProfiles,
  supervisorInvitations,
  supervisorProfiles,
  systemSettings,
  users,
  type RegNumberConfig,
} from '../../db/schema.ts';
import {
  generateSecureToken,
  hashPassword,
  signSessionToken,
  verifyPassword,
} from '../crypto.ts';
import {
  type AuthRequest,
  isInitialAdminEmail,
  requireAuth,
  writeAuditLog,
} from '../authMiddleware.ts';
import { ensureBootstrapData } from '../seed.ts';

export const authAndCatalogRouter = Router();

export async function getRegNumberConfig(): Promise<RegNumberConfig> {
  const rows = await db
    .select()
    .from(systemSettings)
    .where(eq(systemSettings.key, 'registration_number_config'))
    .limit(1);

  if (rows[0]?.value) {
    return rows[0].value as RegNumberConfig;
  }
  return {
    regex: '^NWU/(FCT|FSC|FSS|FHM|FLW|FED)/[0-9]{2}/[0-9]{4}$',
    formatDescription: 'NWU/<FACULTY_CODE>/<YY>/<4-DIGIT_SERIAL> (e.g., NWU/FCT/21/1042)',
    example: 'NWU/FCT/21/1042',
    allowStudentRegistration: true,
  };
}

function validateRegNumber(regNo: string, config: RegNumberConfig): boolean {
  try {
    const regex = new RegExp(config.regex, 'i');
    return regex.test(regNo.trim());
  } catch {
    return false;
  }
}

async function buildFullUserProfile(userId: number) {
  const [userRow] = await db
    .select({
      id: users.id,
      uid: users.uid,
      email: users.email,
      fullName: users.fullName,
      role: users.role,
      isVerified: users.isVerified,
      isActive: users.isActive,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  if (!userRow) return null;

  const [studentProf] = await db
    .select()
    .from(studentProfiles)
    .where(eq(studentProfiles.userId, userId))
    .limit(1);

  const [supervisorProf] = await db
    .select()
    .from(supervisorProfiles)
    .where(eq(supervisorProfiles.userId, userId))
    .limit(1);

  const unreadNotifs = await db
    .select({ value: count() })
    .from(notifications)
    .where(eq(notifications.userId, userId));

  return {
    ...userRow,
    studentProfile: studentProf ?? null,
    supervisorProfile: supervisorProf ?? null,
    notificationCount: unreadNotifs[0]?.value ?? 0,
  };
}

authAndCatalogRouter.get('/bootstrap', async (_req, res) => {
  try {
    await ensureBootstrapData();
    const [
      facultyList,
      departmentList,
      programmeList,
      sessionList,
      regConfig,
      approvedDocStats,
      supervisorRows,
      adminCountRows,
    ] = await Promise.all([
      db.select().from(faculties).orderBy(faculties.name),
      db.select().from(departments).orderBy(departments.name),
      db.select().from(academicProgrammes).orderBy(academicProgrammes.name),
      db.select().from(academicSessions).orderBy(desc(academicSessions.name)),
      getRegNumberConfig(),
      db
        .select({ value: count() })
        .from(researchDocuments)
        .where(eq(researchDocuments.approvalStatus, 'approved')),
      db
        .select({
          id: users.id,
          fullName: users.fullName,
          email: users.email,
          title: supervisorProfiles.title,
          departmentId: supervisorProfiles.departmentId,
          specialization: supervisorProfiles.specialization,
        })
        .from(users)
        .leftJoin(supervisorProfiles, eq(users.id, supervisorProfiles.userId))
        .where(eq(users.role, 'supervisor')),
      db.select({ value: count() }).from(users).where(eq(users.role, 'admin')),
    ]);

    res.json({
      faculties: facultyList,
      departments: departmentList,
      programmes: programmeList,
      sessions: sessionList,
      registrationNumberConfig: regConfig,
      supervisors: supervisorRows,
      stats: {
        approvedDocuments: approvedDocStats[0]?.value ?? 0,
        departments: departmentList.length,
        faculties: facultyList.length,
      },
      hasAdminAccount: (adminCountRows[0]?.value ?? 0) > 0,
    });
  } catch (error) {
    console.error('Bootstrap fetch failed:', error);
    res.status(500).json({ error: 'Unable to load NWU academic catalog.' });
  }
});

authAndCatalogRouter.get('/auth/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureBootstrapData();
    const profile = await buildFullUserProfile(req.dbUser!.id);
    res.json({ user: profile });
  } catch (error) {
    console.error('Auth me error:', error);
    res.status(500).json({ error: 'Unable to load user profile.' });
  }
});

authAndCatalogRouter.post('/auth/register-student', async (req, res) => {
  try {
    await ensureBootstrapData();
    const {
      fullName,
      registrationNumber,
      email,
      password,
      facultyId,
      departmentId,
      programmeId,
      level,
    } = req.body as Record<string, unknown>;

    if (
      typeof fullName !== 'string' ||
      fullName.trim().length < 3 ||
      typeof registrationNumber !== 'string' ||
      typeof email !== 'string' ||
      !email.includes('@') ||
      typeof password !== 'string' ||
      password.length < 8
    ) {
      res.status(400).json({
        error:
          'Please provide full name, valid email address, registration number, and a password of at least 8 characters.',
      });
      return;
    }

    const regConfig = await getRegNumberConfig();
    if (!regConfig.allowStudentRegistration) {
      res.status(403).json({ error: 'Student self-registration is currently closed by the administrator.' });
      return;
    }

    const normalizedReg = registrationNumber.trim().toUpperCase();
    if (!validateRegNumber(normalizedReg, regConfig)) {
      res.status(400).json({
        error: `Your registration number does not follow Northwest University's approved format. Expected format: ${regConfig.formatDescription}`,
      });
      return;
    }

    const normalizedEmail = email.trim().toLowerCase();
    const existingEmail = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);
    if (existingEmail.length > 0) {
      res.status(409).json({ error: 'An account with this email address already exists.' });
      return;
    }

    const existingReg = await db
      .select({ id: studentProfiles.id })
      .from(studentProfiles)
      .where(eq(studentProfiles.registrationNumber, normalizedReg))
      .limit(1);
    if (existingReg.length > 0) {
      res.status(409).json({ error: 'This university registration number is already registered.' });
      return;
    }

    const passwordHash = await hashPassword(password);
    const verificationToken = generateSecureToken(16);
    const uid = `local:${generateSecureToken(12)}`;

    const [createdUser] = await db
      .insert(users)
      .values({
        uid,
        email: normalizedEmail,
        passwordHash,
        fullName: fullName.trim(),
        role: isInitialAdminEmail(normalizedEmail) ? 'admin' : 'student',
        isVerified: isInitialAdminEmail(normalizedEmail),
        verificationToken,
        isActive: true,
      })
      .returning();

    await db.insert(studentProfiles).values({
      userId: createdUser.id,
      registrationNumber: normalizedReg,
      facultyId: typeof facultyId === 'number' ? facultyId : null,
      departmentId: typeof departmentId === 'number' ? departmentId : null,
      programmeId: typeof programmeId === 'number' ? programmeId : null,
      level: typeof level === 'string' && level ? level : '400 Level',
    });

    await db.insert(notifications).values({
      userId: createdUser.id,
      title: 'Verify Your Institutional Account',
      message:
        'Your student account has been created. Complete email verification or await departmental administrator approval for full repository upload privileges.',
      linkTab: 'student',
    });

    await writeAuditLog({
      actorUserId: createdUser.id,
      actorEmail: createdUser.email,
      action: 'student_registered',
      entityType: 'user',
      entityId: createdUser.id,
      details: { registrationNumber: normalizedReg },
    });

    const token = signSessionToken({
      userId: createdUser.id,
      uid: createdUser.uid,
      email: createdUser.email,
      role: createdUser.role,
    });

    const profile = await buildFullUserProfile(createdUser.id);
    res.status(201).json({
      token,
      user: profile,
      verificationRequired: !createdUser.isVerified,
      verificationCodePreview: verificationToken.slice(0, 12),
    });
  } catch (error) {
    console.error('Student registration failed:', error);
    res.status(500).json({ error: 'Student registration failed. Please try again.' });
  }
});

authAndCatalogRouter.post('/auth/register-supervisor', async (req, res) => {
  try {
    await ensureBootstrapData();
    const {
      fullName,
      email,
      password,
      staffId,
      title,
      facultyId,
      departmentId,
      specialization,
      inviteToken,
    } = req.body as Record<string, unknown>;

    if (
      typeof fullName !== 'string' ||
      fullName.trim().length < 3 ||
      typeof email !== 'string' ||
      !email.includes('@') ||
      typeof password !== 'string' ||
      password.length < 8
    ) {
      res.status(400).json({
        error: 'Please enter full name, institutional email, and a password of at least 8 characters.',
      });
      return;
    }

    const normalizedEmail = email.trim().toLowerCase();
    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);
    if (existing.length > 0) {
      res.status(409).json({ error: 'An account with this email address already exists.' });
      return;
    }

    let validInvite = false;
    if (typeof inviteToken === 'string' && inviteToken.trim()) {
      const [inv] = await db
        .select()
        .from(supervisorInvitations)
        .where(eq(supervisorInvitations.token, inviteToken.trim()))
        .limit(1);
      if (
        inv &&
        !inv.revokedAt &&
        inv.expiresAt > new Date() &&
        inv.invitedEmail.toLowerCase() === normalizedEmail
      ) {
        validInvite = true;
      }
    }

    const passwordHash = await hashPassword(password);
    const verificationToken = generateSecureToken(16);
    const uid = `local:${generateSecureToken(12)}`;

    const [createdUser] = await db
      .insert(users)
      .values({
        uid,
        email: normalizedEmail,
        passwordHash,
        fullName: fullName.trim(),
        role: 'supervisor',
        isVerified: validInvite, // Invited supervisors verified for review link; others await admin approval
        verificationToken,
        isActive: true,
      })
      .returning();

    await db.insert(supervisorProfiles).values({
      userId: createdUser.id,
      staffId: typeof staffId === 'string' && staffId.trim() ? staffId.trim() : `NWU/STF/${createdUser.id}`,
      title: typeof title === 'string' && title.trim() ? title.trim() : 'Dr.',
      facultyId: typeof facultyId === 'number' ? facultyId : null,
      departmentId: typeof departmentId === 'number' ? departmentId : null,
      specialization: typeof specialization === 'string' ? specialization.trim() : '',
    });

    await writeAuditLog({
      actorUserId: createdUser.id,
      actorEmail: createdUser.email,
      action: 'supervisor_registered',
      entityType: 'user',
      entityId: createdUser.id,
      details: { viaInvitation: validInvite },
    });

    const token = signSessionToken({
      userId: createdUser.id,
      uid: createdUser.uid,
      email: createdUser.email,
      role: createdUser.role,
    });

    const profile = await buildFullUserProfile(createdUser.id);
    res.status(201).json({
      token,
      user: profile,
      verificationRequired: !createdUser.isVerified,
    });
  } catch (error) {
    console.error('Supervisor registration failed:', error);
    res.status(500).json({ error: 'Supervisor registration failed. Please try again.' });
  }
});

authAndCatalogRouter.post('/auth/login', async (req, res) => {
  try {
    await ensureBootstrapData();
    const { email, password } = req.body as Record<string, unknown>;
    if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const normalizedEmail = email.trim().toLowerCase();
    const [userRow] = await db
      .select()
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    if (!userRow || !userRow.passwordHash) {
      res.status(401).json({
        error: 'Invalid email or password. If you registered with Google, use Sign in with Google.',
      });
      return;
    }

    const valid = await verifyPassword(password, userRow.passwordHash);
    if (!valid) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    if (!userRow.isActive) {
      res.status(403).json({ error: 'Your account has been deactivated. Contact the NWU administrator.' });
      return;
    }

    const token = signSessionToken({
      userId: userRow.id,
      uid: userRow.uid,
      email: userRow.email,
      role: userRow.role,
    });

    const profile = await buildFullUserProfile(userRow.id);
    res.json({ token, user: profile });
  } catch (error) {
    console.error('Login failed:', error);
    res.status(500).json({ error: 'Sign in failed. Please try again.' });
  }
});

authAndCatalogRouter.post('/auth/verify-email', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { code } = req.body as { code?: string };
    const [u] = await db
      .select()
      .from(users)
      .where(eq(users.id, req.dbUser!.id))
      .limit(1);

    if (!u) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    if (u.isVerified) {
      const profile = await buildFullUserProfile(u.id);
      res.json({ user: profile });
      return;
    }

    if (!code || !u.verificationToken || !u.verificationToken.startsWith(code.trim())) {
      res.status(400).json({ error: 'Invalid verification code.' });
      return;
    }

    await db
      .update(users)
      .set({ isVerified: true, verificationToken: null, updatedAt: new Date() })
      .where(eq(users.id, u.id));

    await writeAuditLog({
      actorUserId: u.id,
      actorEmail: u.email,
      action: 'email_verified',
      entityType: 'user',
      entityId: u.id,
    });

    const profile = await buildFullUserProfile(u.id);
    res.json({ user: profile });
  } catch (error) {
    console.error('Verify email failed:', error);
    res.status(500).json({ error: 'Email verification failed.' });
  }
});

authAndCatalogRouter.post('/auth/complete-profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const {
      fullName,
      accountType,
      registrationNumber,
      staffId,
      title,
      facultyId,
      departmentId,
      programmeId,
      specialization,
    } = req.body as Record<string, unknown>;

    if (typeof fullName === 'string' && fullName.trim().length >= 3) {
      await db
        .update(users)
        .set({ fullName: fullName.trim(), updatedAt: new Date() })
        .where(eq(users.id, userId));
    }

    if (accountType === 'student') {
      if (typeof registrationNumber !== 'string' || !registrationNumber.trim()) {
        res.status(400).json({ error: 'University registration number is required.' });
        return;
      }
      const regConfig = await getRegNumberConfig();
      const normalizedReg = registrationNumber.trim().toUpperCase();
      if (!validateRegNumber(normalizedReg, regConfig)) {
        res.status(400).json({
          error: `Registration number does not follow NWU format: ${regConfig.formatDescription}`,
        });
        return;
      }

      const [existingStudent] = await db
        .select()
        .from(studentProfiles)
        .where(eq(studentProfiles.userId, userId))
        .limit(1);

      if (existingStudent) {
        await db
          .update(studentProfiles)
          .set({
            registrationNumber: normalizedReg,
            facultyId: typeof facultyId === 'number' ? facultyId : existingStudent.facultyId,
            departmentId: typeof departmentId === 'number' ? departmentId : existingStudent.departmentId,
            programmeId: typeof programmeId === 'number' ? programmeId : existingStudent.programmeId,
          })
          .where(eq(studentProfiles.userId, userId));
      } else {
        await db.insert(studentProfiles).values({
          userId,
          registrationNumber: normalizedReg,
          facultyId: typeof facultyId === 'number' ? facultyId : null,
          departmentId: typeof departmentId === 'number' ? departmentId : null,
          programmeId: typeof programmeId === 'number' ? programmeId : null,
        });
      }
    } else if (accountType === 'supervisor') {
      if (req.dbUser!.role === 'student') {
        await db
          .update(users)
          .set({ role: 'supervisor', isVerified: false, updatedAt: new Date() })
          .where(eq(users.id, userId));
      }
      const [existingSup] = await db
        .select()
        .from(supervisorProfiles)
        .where(eq(supervisorProfiles.userId, userId))
        .limit(1);

      if (existingSup) {
        await db
          .update(supervisorProfiles)
          .set({
            staffId: typeof staffId === 'string' && staffId.trim() ? staffId.trim() : existingSup.staffId,
            title: typeof title === 'string' && title.trim() ? title.trim() : existingSup.title,
            facultyId: typeof facultyId === 'number' ? facultyId : existingSup.facultyId,
            departmentId: typeof departmentId === 'number' ? departmentId : existingSup.departmentId,
            specialization: typeof specialization === 'string' ? specialization.trim() : existingSup.specialization,
          })
          .where(eq(supervisorProfiles.userId, userId));
      } else {
        await db.insert(supervisorProfiles).values({
          userId,
          staffId: typeof staffId === 'string' && staffId.trim() ? staffId.trim() : `NWU/STF/${userId}`,
          title: typeof title === 'string' && title.trim() ? title.trim() : 'Dr.',
          facultyId: typeof facultyId === 'number' ? facultyId : null,
          departmentId: typeof departmentId === 'number' ? departmentId : null,
          specialization: typeof specialization === 'string' ? specialization.trim() : '',
        });
      }
    }

    const profile = await buildFullUserProfile(userId);
    res.json({ user: profile });
  } catch (error) {
    console.error('Complete profile error:', error);
    res.status(500).json({ error: 'Unable to update academic profile.' });
  }
});

// One-time first-run Admin Claim (locked once an admin exists unless server ADMIN_PASSCODE matches)
authAndCatalogRouter.post('/auth/claim-admin', async (req, res) => {
  try {
    await ensureBootstrapData();
    const { fullName, email, password, adminPasscode } = req.body as Record<string, unknown>;
    if (
      typeof fullName !== 'string' ||
      fullName.trim().length < 3 ||
      typeof email !== 'string' ||
      !email.includes('@') ||
      typeof password !== 'string' ||
      password.length < 8
    ) {
      res.status(400).json({ error: 'Full name, email, and 8+ character password are required.' });
      return;
    }

    const configuredPasscode = process.env['ADMIN_PASSCODE'];
    const [{ value: existingAdmins }] = await db
      .select({ value: count() })
      .from(users)
      .where(eq(users.role, 'admin'));

    if (configuredPasscode) {
      if (adminPasscode !== configuredPasscode) {
        res.status(403).json({ error: 'Invalid server administrator passcode.' });
        return;
      }
    } else if (existingAdmins > 0) {
      res.status(403).json({
        error: 'An administrator account has already been claimed. Sign in with an existing admin account.',
      });
      return;
    }

    const normalizedEmail = email.trim().toLowerCase();
    const passwordHash = await hashPassword(password);
    const [existingUser] = await db
      .select()
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    let adminUser;
    if (existingUser) {
      [adminUser] = await db
        .update(users)
        .set({
          fullName: fullName.trim(),
          passwordHash,
          role: 'admin',
          isVerified: true,
          isActive: true,
          updatedAt: new Date(),
        })
        .where(eq(users.id, existingUser.id))
        .returning();
    } else {
      [adminUser] = await db
        .insert(users)
        .values({
          uid: `local:${generateSecureToken(12)}`,
          email: normalizedEmail,
          passwordHash,
          fullName: fullName.trim(),
          role: 'admin',
          isVerified: true,
          isActive: true,
        })
        .returning();
    }

    await writeAuditLog({
      actorUserId: adminUser.id,
      actorEmail: adminUser.email,
      action: 'admin_claimed',
      entityType: 'user',
      entityId: adminUser.id,
    });

    const token = signSessionToken({
      userId: adminUser.id,
      uid: adminUser.uid,
      email: adminUser.email,
      role: adminUser.role,
    });
    const profile = await buildFullUserProfile(adminUser.id);
    res.status(201).json({ token, user: profile });
  } catch (error) {
    console.error('Claim admin error:', error);
    res.status(500).json({ error: 'Failed to initialize administrator account.' });
  }
});

authAndCatalogRouter.get('/notifications', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, req.dbUser!.id))
      .orderBy(desc(notifications.createdAt))
      .limit(25);
    res.json({ notifications: rows });
  } catch (error) {
    console.error('Fetch notifications error:', error);
    res.status(500).json({ error: 'Unable to fetch notifications.' });
  }
});

authAndCatalogRouter.post('/notifications/:id/read', requireAuth, async (req: AuthRequest, res) => {
  try {
    const notifId = Number(req.params['id']);
    if (!Number.isInteger(notifId)) {
      res.status(400).json({ error: 'Invalid notification ID.' });
      return;
    }
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(eq(notifications.id, notifId));
    res.json({ ok: true });
  } catch (error) {
    console.error('Mark notification read error:', error);
    res.status(500).json({ error: 'Unable to update notification.' });
  }
});

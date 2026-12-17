import { count, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  academicProgrammes,
  academicSessions,
  departments,
  extractedDocumentTexts,
  faculties,
  researchDocuments,
  researchKeywords,
  systemSettings,
  type ChapterTemplateItem,
  type RegNumberConfig,
} from '../db/schema.ts';
import { saveBufferToStorage } from './documentProcessor.ts';

const COMPUTING_TEMPLATE: ChapterTemplateItem[] = [
  { key: 'title_page', title: 'Title Page & Declaration', description: 'Official NWU Kano cover page, certification, and dedication.', required: true },
  { key: 'abstract', title: 'Abstract', description: 'Concise 250–350 word summary of problem, methodology, and key findings.', required: true },
  { key: 'chapter_1', title: 'Chapter One: Introduction', description: 'Background of study, problem statement, aim & objectives, scope, and significance.', required: true },
  { key: 'chapter_2', title: 'Chapter Two: Literature Review', description: 'Conceptual framework, theoretical review, and critical analysis of related empirical works.', required: true },
  { key: 'chapter_3', title: 'Chapter Three: System Analysis & Methodology', description: 'Research methodology, requirements specification, system architecture, and design diagrams.', required: true },
  { key: 'chapter_4', title: 'Chapter Four: System Implementation & Evaluation', description: 'Implementation details, testing results, performance metrics, and discussion.', required: true },
  { key: 'chapter_5', title: 'Chapter Five: Summary, Conclusion & Recommendations', description: 'Summary of findings, limitations, conclusions, and future work.', required: true },
  { key: 'references', title: 'References', description: 'Complete APA / IEEE bibliography matching all in-text citations.', required: true },
  { key: 'appendices', title: 'Appendices', description: 'Source code excerpts, questionnaires, and ethical approval letters.', required: false },
];

const SCIENCE_TEMPLATE: ChapterTemplateItem[] = [
  { key: 'title_page', title: 'Title Page & Certification', description: 'NWU Faculty of Science thesis cover and supervisor sign-off.', required: true },
  { key: 'abstract', title: 'Abstract', description: 'Structured summary of experimental objectives, methods, and results.', required: true },
  { key: 'chapter_1', title: 'Chapter One: Introduction', description: 'Background, justification, hypotheses, and research aims.', required: true },
  { key: 'chapter_2', title: 'Chapter Two: Literature Review', description: 'Review of scientific principles and related empirical investigations.', required: true },
  { key: 'chapter_3', title: 'Chapter Three: Materials & Methods', description: 'Study area (Kano/Nigeria), reagents, instruments, sampling, and lab protocols.', required: true },
  { key: 'chapter_4', title: 'Chapter Four: Results & Discussion', description: 'Statistical tables, analytical observations, and interpretation.', required: true },
  { key: 'chapter_5', title: 'Chapter Five: Conclusion & Recommendations', description: 'Key conclusions and applied scientific recommendations.', required: true },
  { key: 'references', title: 'References', description: 'Formatted scientific references.', required: true },
  { key: 'appendices', title: 'Appendices', description: 'Raw lab datasets and instrument calibration logs.', required: false },
];

const SOCIAL_TEMPLATE: ChapterTemplateItem[] = [
  { key: 'title_page', title: 'Title Page & Approval', description: 'Official NWU project title page and departmental approval.', required: true },
  { key: 'abstract', title: 'Abstract', description: 'Overview of research question, survey/econometric design, and policy findings.', required: true },
  { key: 'chapter_1', title: 'Chapter One: Introduction', description: 'Background, problem statement, research questions, hypotheses, and scope.', required: true },
  { key: 'chapter_2', title: 'Chapter Two: Literature & Theoretical Framework', description: 'Conceptual definitions, economic/social theories, and empirical review.', required: true },
  { key: 'chapter_3', title: 'Chapter Three: Research Methodology', description: 'Population, sample size, data collection instrument, and estimation technique.', required: true },
  { key: 'chapter_4', title: 'Chapter Four: Data Presentation & Analysis', description: 'Descriptive statistics, hypothesis testing, and discussion of findings.', required: true },
  { key: 'chapter_5', title: 'Chapter Five: Summary, Conclusion & Recommendations', description: 'Policy implications, limitations, and recommendations.', required: true },
  { key: 'references', title: 'References', description: 'APA 7th edition reference list.', required: true },
  { key: 'appendices', title: 'Appendices', description: 'Survey questionnaires and regression outputs.', required: false },
];

const DEFAULT_REG_CONFIG: RegNumberConfig = {
  regex: '^NWU/(FCT|FSC|FSS|FHM|FLW|FED)/[0-9]{2}/[0-9]{4}$',
  formatDescription: 'NWU/<FACULTY_CODE>/<YY>/<4-DIGIT_SERIAL> (e.g., NWU/FCT/21/1042)',
  example: 'NWU/FCT/21/1042',
  allowStudentRegistration: true,
};

const SAMPLE_PAPERS = [
  {
    title: 'Design and Evaluation of an AutomatedHausa-English Academic Document Summarization Pipeline for Nigerian University Archives',
    authorName: 'Amina Bello Abdullahi (Sample)',
    regNo: 'NWU/FCT/20/1014',
    deptCode: 'CSC',
    year: 2024,
    supervisor: 'Dr. Ibrahim Musa Danjuma',
    category: 'Undergraduate Thesis',
    keywords: ['NLP', 'Hausa Language', 'Academic Summarization', 'Institutional Repository', 'Kano'],
    abstract:
      'University repositories in Northern Nigeria preserve thousands of undergraduate and postgraduate theses in static PDF formats that remain difficult to query across bilingual academic contexts. This study designed and evaluated a transformer-assisted extraction and summarization pipeline tailored for Northwest University, Kano research archives. Using 120 anonymized computer science and humanities abstracts, the system achieved a 41% reduction in literature screening time among final-year students. Key limitations included scarcity of annotated Hausa technical corpora and noisy optical character recognition on scanned legacy theses.',
    fullText: `CHAPTER ONE: INTRODUCTION
1.1 Background of the Study
Academic repositories serve as the institutional memory of universities, preserving empirical investigations conducted by undergraduate and postgraduate scholars. At Northwest University, Kano, thousands of final-year projects are submitted annually, yet many remain locked in physical binders or unindexed PDF files.
1.2 Problem Statement
Students beginning their final-year research spend excessive time manually reading dozens of past theses to determine whether a proposed problem has already been investigated, and legacy scanned documents lack semantic indexing.
1.3 Aim and Objectives
The aim of this project is to design and evaluate an automated bilingual academic summarization pipeline. Specific objectives are: (1) extract clean text from PDF and DOCX thesis submissions, (2) evaluate extractive and abstractive summarization quality on Nigerian institutional theses, and (3) measure literature screening efficiency with 40 final-year students.

CHAPTER TWO: LITERATURE REVIEW
Prior repository systems such as DSpace and EPrints focus on metadata cataloging (Author, Year, Department) without deep semantic summarization. Recent studies on low-resource African languages emphasize the gap in domain-specific Hausa academic terminology.

CHAPTER THREE: METHODOLOGY
We collected 120 sample thesis chapters across Computer Science and Humanities at NWU Kano. Text extraction combined pdf-parse and optical fallback, followed by structured section segmentation (Problem, Objectives, Methodology, Findings, Limitations).

CHAPTER FOUR: RESULTS AND DISCUSSION
Participants in the evaluation cohort reduced literature triage time by 41% compared to manual keyword browsing. However, accuracy degraded on multi-column scanned tables and older dot-matrix printed appendices.

CHAPTER FIVE: CONCLUSION AND RECOMMENDATIONS
Limitations include lack of standardized Hausa STEM glossaries and reliance on clean text layers in uploaded PDFs. Future research should investigate optical character recognition (OCR) pipelines for pre-2018 physical archives and cross-departmental citation linking.`,
  },
  {
    title: 'Machine Learning Intrusion Detection for Campus Area Wireless Networks: A Case Study of Northwest University, Kano',
    authorName: 'Sadiq Umar Farouk (Sample)',
    regNo: 'NWU/FCT/20/1089',
    deptCode: 'CYB',
    year: 2024,
    supervisor: 'Prof. Halima Lawal Kurfi',
    category: 'Undergraduate Thesis',
    keywords: ['Cyber Security', 'Intrusion Detection', 'Random Forest', 'Campus Network', 'Packet Analysis'],
    abstract:
      'Campus Wi-Fi infrastructures face recurring ARP spoofing, credential stuffing, and unauthorized port scanning attacks during peak examination and registration periods. This thesis evaluates lightweight supervised intrusion detection models (Random Forest, Gradient Boosted Trees, and Logistic Regression) trained on anonymized NWU campus flow telemetry alongside the CIC-IDS2017 benchmark. Random Forest achieved 97.4% detection accuracy with a 1.2% false-positive rate in offline evaluation. The study notes limitations in detecting encrypted zero-day payload anomalies and recommends deploying automated alert triage within university ICT NOC dashboards.',
    fullText: `CHAPTER ONE: INTRODUCTION
1.1 Background
University campus networks support thousands of concurrent student devices, learning portals, and administrative systems. At Northwest University, Kano, rapid growth in wireless access points has expanded the attack surface for rogue access points and denial-of-service floods.
1.2 Problem Statement
Signature-based firewalls fail to detect behavioral anomalies such as slow-rate brute-force attempts against student portals.
1.3 Objectives
(1) Profile normal vs anomalous campus flow patterns, (2) train and compare Random Forest and Gradient Boosted classifiers, and (3) minimize false positives during high-concurrency course registration.

CHAPTER THREE: METHODOLOGY
NetFlow headers were captured over 14 days from a mirrored lab subnet and combined with CIC-IDS2017 features. Feature selection used mutual information ranking across 24 packet-timing and byte-ratio attributes.

CHAPTER FOUR: FINDINGS
Random Forest attained 97.4% accuracy and 0.96 F1-score on known scan and DoS traffic, outperforming Logistic Regression (88.1%). Model inference latency averaged 4.3 ms per flow window.

CHAPTER FIVE: LIMITATIONS AND RECOMMENDATIONS
Because TLS 1.3 encrypts application payloads, flow-header models cannot inspect malicious encrypted scripts. Future research should integrate DNS query entropy monitoring and federated threat sharing across Nigerian tertiary institutions.`,
  },
  {
    title: 'Micro-Grid Solar PV Sizing and Load Forecasting for Academic Laboratories in Semi-Arid Northern Nigeria',
    authorName: 'Zainab Garba Tijjani (Sample)',
    regNo: 'NWU/FCT/19/0842',
    deptCode: 'SEN',
    year: 2023,
    supervisor: 'Dr. Kabiru Ahmad Sani',
    category: 'Postgraduate Dissertation',
    keywords: ['Solar Microgrid', 'Load Forecasting', 'Software Simulation', 'Kano', 'Energy Optimization'],
    abstract:
      'Unreliable grid electricity disrupts laboratory computing and research instrumentation across Nigerian universities. This dissertation develops a software simulation and ARIMA-LSTM hybrid load forecasting tool calibrated with Kano meteorological irradiance and Harmattan dust attenuation factors. Across three NWU computing laboratories, optimal battery-inverter scheduling lowered diesel generator runtime by 63% over a 12-month simulation horizon. Limitations include absence of real-time smart-meter telemetry from older campus buildings and sensitivity to seasonal dust accumulation rates.',
    fullText: `CHAPTER ONE: INTRODUCTION
Frequent grid outages impose high diesel operating costs on university research laboratories in Kano State.
Problem Statement: Static solar sizing formulas ignore Harmattan dust deposition and afternoon peak cooling loads.
Objectives: Model Kano solar irradiance degradation, forecast hourly laboratory demand, and optimize hybrid battery dispatch.

CHAPTER THREE: SYSTEM DESIGN & METHODOLOGY
Historical irradiance data for Kano (12.0022 N, 8.5920 E) was combined with laboratory equipment power logs. A Python-based discrete-time simulator compared rule-based versus predictive LSTM battery dispatch.

CHAPTER FOUR: RESULTS
Predictive scheduling reduced simulated diesel fuel consumption by 63% and extended battery state-of-health margins by avoiding deep discharges below 25% SoC.

CHAPTER FIVE: LIMITATIONS & FUTURE WORK
Data collection relied on manual clamp-meter audits rather than continuous IoT telemetry. Future studies should deploy low-cost ESP32 energy monitors across faculty blocks to validate real-time forecasts.`,
  },
  {
    title: 'Impact of Digital Financial Inclusion on Micro-Enterprise Growth in Kano Metropolis',
    authorName: 'Yusuf Ibrahim Bichi (Sample)',
    regNo: 'NWU/FSS/20/2031',
    deptCode: 'ECO',
    year: 2024,
    supervisor: 'Dr. Fatima Aliyu Dantata',
    category: 'Undergraduate Thesis',
    keywords: ['Digital Finance', 'POS Agents', 'SMEs', 'Kano Metropolis', 'Econometrics'],
    abstract:
      'This study examines how mobile banking, POS agent networks, and instant inter-bank transfers influence revenue stability and inventory turnover among 384 micro-enterprises in Sabon Gari, Dawanau, and Kurmi markets in Kano Metropolis. Using structured questionnaires and multiple OLS regression, mobile payment adoption showed a statistically significant positive association with monthly working-capital velocity (beta = 0.38, p < 0.01). Persistent network downtime during peak trading hours and transaction reversal delays emerged as primary constraints.',
    fullText: `CHAPTER ONE: INTRODUCTION
Micro and small enterprises form the backbone of commercial activity in Kano Metropolis. Recent cashless policy shifts accelerated reliance on POS agents and USSD/mobile transfers.
Problem Statement: Empirical evidence on whether transaction fees and network failures offset liquidity gains for small traders in Kano remains fragmented.

CHAPTER THREE: METHODOLOGY
A multistage stratified sample of 384 traders across three major Kano markets was surveyed. Reliability tested via Cronbach alpha (0.84) and analyzed with OLS regression controlling for trader education, business age, and initial capital.

CHAPTER FOUR: FINDINGS
Digital payment adoption correlated with 22% faster inventory restocking cycles, though 61% of respondents reported at least two unresolved failed-transfer disputes per month.

CHAPTER FIVE: LIMITATIONS & RECOMMENDATIONS
Self-reported revenue figures introduce recall bias. Future research should use longitudinal transaction diaries and evaluate fintech dispute-resolution turnaround times.`,
  },
  {
    title: 'Phytochemical Screening and Antimicrobial Efficacy of Moringa oleifera Extracts Against Clinical Isolates in Kano',
    authorName: 'Hauwa Muhammad Koki (Sample)',
    regNo: 'NWU/FSC/20/1519',
    deptCode: 'BIO',
    year: 2025,
    supervisor: 'Prof. Abubakar Shehu Ringim',
    category: 'Undergraduate Thesis',
    keywords: ['Moringa oleifera', 'Antimicrobial', 'Phytochemistry', 'Kano', 'Microbiology'],
    abstract:
      'Rising antimicrobial resistance necessitates rigorous evaluation of locally abundant medicinal flora. Aqueous and ethanolic leaf extracts of Moringa oleifera harvested in Kano State were screened for alkaloids, flavonoids, tannins, and saponins, and tested via agar well diffusion against clinical isolates of Escherichia coli and Staphylococcus aureus. Ethanolic extracts produced concentration-dependent inhibition zones up to 16.5 mm against S. aureus at 200 mg/mL. Limitations include lack of HPLC compound isolation and in-vivo toxicity profiling.',
    fullText: `CHAPTER ONE: INTRODUCTION
Antimicrobial resistance poses a growing public health challenge in Northern Nigeria, prompting renewed scientific investigation of ethnobotanical remedies.

CHAPTER THREE: MATERIALS AND METHODS
Fresh Moringa oleifera leaves were authenticated at the NWU Herbarium, shade-dried, and extracted using Soxhlet ethanol and distilled water. Agar well diffusion assays measured inhibition zones in millimeters against standard clinical isolates.

CHAPTER FOUR: RESULTS
Ethanolic extracts exhibited stronger inhibitory activity (16.5 mm at 200 mg/mL against S. aureus) than aqueous extracts (11.2 mm), likely reflecting higher flavonoid and tannin solubility.

CHAPTER FIVE: CONCLUSION AND FUTURE DIRECTIONS
While crude extracts demonstrate promising in-vitro activity, future investigations should apply HPLC-MS fractionation to isolate active biomolecules and determine minimum bactericidal concentrations.`,
  },
];

let bootstrapPromise: Promise<void> | null = null;

export async function ensureBootstrapData(): Promise<void> {
  if (bootstrapPromise) return bootstrapPromise;
  bootstrapPromise = runBootstrap().catch((err) => {
    bootstrapPromise = null;
    console.error('Bootstrap seeding error:', err);
  });
  return bootstrapPromise;
}

async function runBootstrap(): Promise<void> {
  const [{ value: facultyCount }] = await db.select({ value: count() }).from(faculties);

  if (facultyCount === 0) {
    const insertedFaculties = await db
      .insert(faculties)
      .values([
        { name: 'Faculty of Computing', code: 'FCT', description: 'Computer Science, Software Engineering, and Cyber Security' },
        { name: 'Faculty of Science', code: 'FSC', description: 'Pure and Applied Sciences' },
        { name: 'Faculty of Social & Management Sciences', code: 'FSS', description: 'Economics, Accounting, and Management' },
        { name: 'Faculty of Humanities', code: 'FHM', description: 'Languages, History, and Islamic Studies' },
        { name: 'Faculty of Education', code: 'FED', description: 'Science and Arts Education' },
      ])
      .returning();

    const fMap = new Map(insertedFaculties.map((f) => [f.code, f.id]));

    const insertedDepts = await db
      .insert(departments)
      .values([
        { facultyId: fMap.get('FCT')!, name: 'Computer Science', code: 'CSC', chapterTemplate: COMPUTING_TEMPLATE },
        { facultyId: fMap.get('FCT')!, name: 'Software Engineering', code: 'SEN', chapterTemplate: COMPUTING_TEMPLATE },
        { facultyId: fMap.get('FCT')!, name: 'Cyber Security', code: 'CYB', chapterTemplate: COMPUTING_TEMPLATE },
        { facultyId: fMap.get('FSC')!, name: 'Mathematics', code: 'MTH', chapterTemplate: SCIENCE_TEMPLATE },
        { facultyId: fMap.get('FSC')!, name: 'Biological Sciences', code: 'BIO', chapterTemplate: SCIENCE_TEMPLATE },
        { facultyId: fMap.get('FSS')!, name: 'Economics', code: 'ECO', chapterTemplate: SOCIAL_TEMPLATE },
        { facultyId: fMap.get('FHM')!, name: 'Islamic Studies', code: 'ISL', chapterTemplate: SOCIAL_TEMPLATE },
        { facultyId: fMap.get('FED')!, name: 'Science Education', code: 'SED', chapterTemplate: SOCIAL_TEMPLATE },
      ])
      .returning();

    const dMap = new Map(insertedDepts.map((d) => [d.code, d.id]));

    await db.insert(academicProgrammes).values([
      { departmentId: dMap.get('CSC')!, name: 'B.Sc. Computer Science', degreeType: 'B.Sc.' },
      { departmentId: dMap.get('CSC')!, name: 'M.Sc. Computer Science', degreeType: 'M.Sc.' },
      { departmentId: dMap.get('SEN')!, name: 'B.Sc. Software Engineering', degreeType: 'B.Sc.' },
      { departmentId: dMap.get('CYB')!, name: 'B.Sc. Cyber Security', degreeType: 'B.Sc.' },
      { departmentId: dMap.get('MTH')!, name: 'B.Sc. Mathematics', degreeType: 'B.Sc.' },
      { departmentId: dMap.get('BIO')!, name: 'B.Sc. Biology', degreeType: 'B.Sc.' },
      { departmentId: dMap.get('ECO')!, name: 'B.Sc. Economics', degreeType: 'B.Sc.' },
      { departmentId: dMap.get('ISL')!, name: 'B.A. Islamic Studies', degreeType: 'B.A.' },
      { departmentId: dMap.get('SED')!, name: 'B.Sc. (Ed) Computer Science', degreeType: 'B.Sc. (Ed)' },
    ]);

    await db.insert(academicSessions).values([
      { name: '2022/2023', isCurrent: false },
      { name: '2023/2024', isCurrent: false },
      { name: '2024/2025', isCurrent: true },
      { name: '2025/2026', isCurrent: false },
    ]);
  }

  // Ensure default registration number config exists
  const existingRegSetting = await db
    .select()
    .from(systemSettings)
    .where(eq(systemSettings.key, 'registration_number_config'))
    .limit(1);

  if (existingRegSetting.length === 0) {
    await db.insert(systemSettings).values({
      key: 'registration_number_config',
      value: DEFAULT_REG_CONFIG,
    });
  }

  // Seed clearly-labelled demonstration sample repository records if repository is empty
  const [{ value: docCount }] = await db.select({ value: count() }).from(researchDocuments);
  if (docCount === 0) {
    const allDepts = await db.select().from(departments);
    const allSessions = await db.select().from(academicSessions);
    const allProgs = await db.select().from(academicProgrammes);
    const deptByCode = new Map(allDepts.map((d) => [d.code, d]));
    const session2024 = allSessions.find((s) => s.name === '2024/2025') ?? allSessions[0];

    for (const paper of SAMPLE_PAPERS) {
      const dept = deptByCode.get(paper.deptCode) ?? allDepts[0];
      const prog = allProgs.find((p) => p.departmentId === dept.id) ?? allProgs[0];
      const fileContent = `${paper.title}\nAuthor: ${paper.authorName} (${paper.regNo})\nSupervisor: ${paper.supervisor}\nAcademic Year: ${paper.year}\n\nABSTRACT\n${paper.abstract}\n\n${paper.fullText}\n`;
      const { fileKey, safeName } = saveBufferToStorage(
        Buffer.from(fileContent, 'utf8'),
        `${paper.deptCode}_${paper.year}_sample.txt`,
      );

      const [insertedDoc] = await db
        .insert(researchDocuments)
        .values({
          title: paper.title,
          authorName: paper.authorName,
          registrationNumber: paper.regNo,
          showAuthorPublicly: true,
          facultyId: dept.facultyId,
          departmentId: dept.id,
          programmeId: prog?.id ?? null,
          sessionId: session2024?.id ?? null,
          academicYear: paper.year,
          supervisorName: paper.supervisor,
          abstract: paper.abstract,
          researchCategory: paper.category,
          approvalStatus: 'approved',
          fileName: safeName,
          fileKey,
          fileMimeType: 'text/plain',
          fileSizeBytes: Buffer.byteLength(fileContent, 'utf8'),
          pageCount: 5,
          isSampleRecord: true,
          downloadCount: 0,
        })
        .returning();

      await db.insert(extractedDocumentTexts).values({
        documentId: insertedDoc.id,
        fullText: paper.fullText,
        sections: paper.fullText
          .split(/\nCHAPTER /i)
          .filter((c) => c.trim().length > 20)
          .map((chunk, i) => ({
            page: i + 1,
            heading: chunk.split('\n')[0].slice(0, 80),
            excerpt: chunk.slice(0, 650),
          })),
        extractedMetadata: {
          wordCount: paper.fullText.split(/\s+/).length,
          source: 'Demonstration Sample Record',
        },
      });

      await db.insert(researchKeywords).values(
        paper.keywords.map((keyword) => ({
          documentId: insertedDoc.id,
          keyword,
        })),
      );
    }
  }
}

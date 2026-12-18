import type { DeckDocumentV1 } from "./deck";

export const DEFAULT_WORKSPACE_ID = "ws_default";
export const DEFAULT_WORKSPACE_SLUG = "default";

export const MAX_HTML_BYTES = 1024 * 1024;
export const MAX_BLOOM_HTML_BYTES = 10 * 1024 * 1024;
export const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MiB max study file on Free
export const MAX_BLOOM_FILE_BYTES = 25 * 1024 * 1024; // 25 MiB max study file on Bloom/Centre
export const MAX_FREE_STATE_BYTES = 128 * 1024;
export const MAX_STATE_BYTES = 512 * 1024;
export const MAX_BLOOM_STATE_BYTES = 1024 * 1024;
export const QUIZ_SCHEMA_VERSION = 1 as const;
export const MAX_QUIZ_QUESTIONS = 200;
export const MAX_QUIZ_BYTES = 2 * 1024 * 1024; // 2 MiB max JSON payload
export const DECK_SCHEMA_VERSION = 1 as const;
export const MAX_DECK_CARDS = 500;
export const MAX_DECK_BYTES = 2 * 1024 * 1024; // 2 MiB max JSON payload
export const MAX_TAGS_PER_DOCUMENT = 20;
export const MAX_TAG_LENGTH = 40;
export const MAX_SUBJECT_LENGTH = 80;
export const MAX_FOLDER_NAME_LENGTH = 100;
export const MAX_FOLDER_DEPTH = 8;
export const MAX_DESCRIPTION_LENGTH = 1000;
export const MAX_CHANGE_SUMMARY_LENGTH = 200;
export const PASSCODE_MIN_LENGTH = 4;
export const PASSCODE_MAX_LENGTH = 64;
export const PASSCODE_HEADER = "X-Document-Passcode";

export const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const STATE_TOKEN = /^[A-Za-z0-9_-]{32,128}$/;
export const STATE_TOKEN_HEADER = "X-State-Token";
export const STATE_ID_HEADER = "X-State-Id";
export const D1_BOOKMARK_HEADER = "X-D1-Bookmark";
export const WORKSPACE_ID_HEADER = "X-Workspace-Id";
export const VIEWER_TOKEN_PARAM = "vt";
export const API_KEY_PREFIX = "hd_live_";
export const OAUTH_ACCESS_TOKEN_PREFIX = "hd_mcp_";
export const OAUTH_REFRESH_TOKEN_PREFIX = "hd_rt_";
export const OAUTH_CLIENT_ID_PREFIX = "mcp_cli_";
export const ATTEMPT_ID_REGEX = /^att_[0-9a-f]{16,32}$/;
export const ATTEMPT_ATTACHMENT_ID_REGEX = /^attimg_[0-9a-f]{16,32}$/;
export const FILE_ANNOTATION_ID_REGEX = /^ann_[0-9a-f]{16,32}$/;
export const MAX_ANNOTATIONS_PER_DOCUMENT = 200;
export const MAX_ANNOTATION_LABEL_LENGTH = 160;
export const MAX_ANNOTATION_QUOTE_LENGTH = 2000;
export const MAX_ANNOTATION_NOTE_LENGTH = 4000;
export const MAX_ANNOTATION_TAGS = 8;
export const MAX_ANNOTATION_TAG_LENGTH = 32;
export const MAX_ATTEMPT_ATTACHMENT_BYTES = 6 * 1024 * 1024; // 6 MiB per handwritten work photo
export const MAX_ATTEMPT_ATTACHMENTS_PER_QUESTION = 4;
export const MAX_API_KEY_NAME_LENGTH = 80;
export const VIEWER_JWT_TTL_SECONDS = 30 * 60; // 30 minutes (15-60 min guardrail)

export const MCP_SUPPORTED_SCOPES = [
  "documents:read",
  "documents:write",
  "documents:delete",
  "folders:write",
  "attempts:read",
  "attempts:write",
] as const;

export type McpScope = (typeof MCP_SUPPORTED_SCOPES)[number];

export type StateMode = "link" | "account";
export type WorkspaceType = "personal" | "organization";
export type PlanTier = "free" | "bloom" | "centre";
export type WorkspaceRole = "owner" | "admin" | "teacher" | "student";
export type DocumentKind = "html" | "quiz" | "file" | "deck";
export type DocumentVisibility =
  "private" | "unlisted" | "workspace" | "assigned";
export type ViewerMode = "view" | "preview" | "exam";

export const ALL_SCOPES = [
  "workspace:read",
  "workspace:manage",
  "documents:read",
  "documents:write",
  "documents:delete",
  "folders:write",
  "states:read",
  "states:write",
  "states:delete",
  "attempts:read",
  "attempts:write",
  "grades:write",
  "classes:manage",
] as const;

export type Scope = (typeof ALL_SCOPES)[number];

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  image: string | null;
  emailVerified: boolean;
  hasPassword?: boolean;
}

export interface UpdateProfileResponse {
  user: UserProfile;
}

export interface ChangePasswordResponse {
  updated: boolean;
  hasPassword: boolean;
}

export const AI_PROVIDER_IDS = ["claude", "chatgpt", "gemini"] as const;

export type AiProviderId = (typeof AI_PROVIDER_IDS)[number];

export function isAiProviderId(value: unknown): value is AiProviderId {
  return (
    typeof value === "string" &&
    (AI_PROVIDER_IDS as readonly string[]).includes(value)
  );
}

export const STUDY_METHOD_IDS = [
  "quizzes",
  "flashcards",
  "notes",
  "all",
] as const;

export type StudyMethodId = (typeof STUDY_METHOD_IDS)[number];

export function isStudyMethodId(value: unknown): value is StudyMethodId {
  return (
    typeof value === "string" &&
    (STUDY_METHOD_IDS as readonly string[]).includes(value)
  );
}

export const MIN_TEXT_SIZE = 80;
export const MAX_TEXT_SIZE = 150;
export const DEFAULT_TEXT_SIZE = 100;

export interface UserSettings {
  preferredAiProvider: AiProviderId;
  preferredStudyMethod?: StudyMethodId;
  /**
   * UI & study text size percentage (80–150, default 100).
   */
  textSize?: number;
  /**
   * Whether to show the Flag button on quiz questions (default false).
   */
  quizShowFlag?: boolean;
  /**
   * Whether to show Confidence rating buttons on quiz questions in Practice mode (default false).
   */
  quizShowConfidence?: boolean;
  /**
   * Onboarding completion state:
   * - `undefined`: pre-existing account created before onboarding tracking (skip onboarding)
   * - `null`: newly created account with onboarding pending
   * - ISO-8601 string: timestamp when onboarding was completed or skipped
   */
  onboardingCompletedAt?: string | null;
  referralSource?: string | null;
}

export type UserSettingsPatch = Partial<UserSettings>;

export interface UserSettingsResponse {
  settings: UserSettings;
  updatedAt: string | null;
}

export interface SeedStarterSpaceResponse {
  spaceId: string;
  spaceName: string;
  quizId: string;
  deckId: string;
  alreadySeeded: boolean;
}

export const DEFAULT_USER_SETTINGS: UserSettings = {
  preferredAiProvider: "claude",
  textSize: DEFAULT_TEXT_SIZE,
};

export interface AuthIdentifyResponse {
  exists: boolean;
  methods: {
    password: boolean;
    google: boolean;
  };
}

export interface DeleteAccountResponse {
  deleted: boolean;
  deletedWorkspaces: number;
  deletedBlobs: number;
}

export interface WorkspaceMembershipSummary extends WorkspaceSummary {
  role: WorkspaceRole;
}

export interface AuthProvidersInfo {
  emailPassword: boolean;
  google: boolean;
  emailVerification?: boolean;
  passwordReset?: boolean;
}

export interface SessionResponse {
  authenticated: boolean;
  user: UserProfile | null;
  settings?: UserSettings;
  activeWorkspace: WorkspaceMembershipSummary | null;
  workspaces: WorkspaceMembershipSummary[];
  entitlements?: WorkspaceEntitlementsSummary;
  featureUsage?: WorkspaceFeatureUsageSummary;
  providers: AuthProvidersInfo;
}

export interface ViewerTokenClaims {
  iss: "html-daemon-management";
  aud: "html-daemon-content";
  sub: string;
  workspaceId: string;
  docId: string;
  version: number;
  r2Key?: string;
  mode: ViewerMode;
  canWriteState: boolean;
  iat: number;
  exp: number;
  jti: string;
}

export interface ViewerTokenResponse {
  token: string;
  expiresAt: string;
  viewerUrl: string;
}

export interface ApiKeySummary {
  id: string;
  workspaceId: string;
  userId: string;
  name: string;
  keyPrefix: string;
  scopes: string[];
  lastUsedAt: string | null;
  expiresAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export interface CreatedApiKey extends ApiKeySummary {
  key: string;
}

export interface ApiKeyList {
  apiKeys: ApiKeySummary[];
}

export interface ClaimStateResponse {
  claimed: boolean;
  state: DocumentStateRecord;
}

export interface EdgeInitialStatePayload {
  mode: "account";
  documentId: string;
  canWriteState: boolean;
  state: DocumentStateRecord | null;
}

export interface WorkspaceSummary {
  id: string;
  type: WorkspaceType;
  name: string;
  slug: string | null;
  planTier: PlanTier;
  storageUsedBytes: number;
  createdAt: string;
  updatedAt: string;
}

export interface FolderRecord {
  id: string;
  workspaceId: string;
  parentId: string | null;
  name: string;
  icon: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface FolderList {
  folders: FolderRecord[];
}

export interface DocumentMetadata {
  id: string;
  workspaceId: string;
  ownerId: string | null;
  kind: DocumentKind;
  schemaVersion: number | null;
  title: string;
  filename: string;
  mimeType: string | null;
  description: string | null;
  hasExtractedText?: boolean;
  sizeBytes: number;
  contentSha256: string;
  version: number;
  visibility: DocumentVisibility;
  folderId: string | null;
  subject: string | null;
  tags: string[];
  questionCount: number | null;
  clonedFromDocumentId?: string | null;
  cloneCount?: number;
  expiresAt: string | null;
  hasPasscode: boolean;
  createdAt: string;
  updatedAt: string;
  appUrl: string;
  viewUrl: string;
  downloadUrl: string;
}

export interface PublicSharedDocumentMetadata {
  id: string;
  kind: DocumentKind;
  title: string;
  filename: string;
  mimeType: string | null;
  description: string | null;
  sizeBytes: number;
  version: number;
  subject: string | null;
  tags: string[];
  questionCount: number | null;
  cloneCount: number;
  createdAt: string;
  updatedAt: string;
  viewUrl: string;
}

export interface PublicSharedDocumentResponse {
  document: PublicSharedDocumentMetadata;
  /** For HTML documents: standalone content origin URL suitable for sandboxed preview iframe. */
  contentUrl?: string;
  /** For file documents: public content download/preview path on the app origin. */
  fileContentUrl?: string;
  /** For file documents: short extracted or native text preview (when available). */
  textPreview?: string | null;
  /** For flashcard deck documents: full deck payload for preview before cloning. */
  deck?: DeckDocumentV1;
}

export interface CloneDocumentResponse {
  document: DocumentMetadata;
  clonedFromDocumentId: string;
}

export interface DocumentTextResponse {
  documentId: string;
  title: string;
  filename: string;
  kind: DocumentKind;
  mimeType: string | null;
  text: string | null;
  truncated: boolean;
  totalChars: number;
  extractionStatus: "native_text" | "extracted" | "binary_only";
}

export interface DocumentList {
  documents: DocumentMetadata[];
  nextCursor: string | null;
}

export interface WorkspaceTagSummary {
  tag: string;
  documentCount: number;
  latestUpdatedAt: string;
  kinds: DocumentKind[];
}

export interface WorkspaceTagList {
  tags: WorkspaceTagSummary[];
  totalTaggedDocuments: number;
}

export interface DocumentVersionSummary {
  id: string;
  documentId: string;
  version: number;
  kind: DocumentKind;
  sizeBytes: number;
  contentSha256: string;
  createdBy: string | null;
  changeSummary: string | null;
  createdAt: string;
}

export interface DocumentVersionList {
  versions: DocumentVersionSummary[];
}

export interface DocumentStateRecord {
  id: string;
  documentId: string;
  mode: StateMode;
  data: unknown;
  sizeBytes: number;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreatedDocumentStateRecord extends DocumentStateRecord {
  token: string;
}

export interface DocumentStateSummary {
  id: string;
  documentId: string;
  mode: StateMode;
  sizeBytes: number;
  version: number;
  createdAt: string;
  updatedAt: string;
  viewUrl: string;
}

export interface DocumentStateList {
  states: DocumentStateSummary[];
}

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function viewUrl(template: string, id: string): string {
  return template.replace("{id}", id);
}

export function contentOriginFor(template: string, id: string): string {
  return new URL(viewUrl(template, id)).origin;
}

export function htmlObjectKey(
  workspaceId: string,
  documentId: string,
  version: number,
): string {
  return `w/${workspaceId}/d/${documentId}/v${version}.html`;
}

export function quizObjectKey(
  workspaceId: string,
  documentId: string,
  version: number,
): string {
  return `w/${workspaceId}/d/${documentId}/v${version}.quiz.json`;
}

export function quizPublicObjectKey(
  workspaceId: string,
  documentId: string,
  version: number,
): string {
  return `w/${workspaceId}/d/${documentId}/v${version}.quiz.public.json`;
}

export function deckObjectKey(
  workspaceId: string,
  documentId: string,
  version: number,
): string {
  return `w/${workspaceId}/d/${documentId}/v${version}.deck.json`;
}

export function fileObjectKey(
  workspaceId: string,
  documentId: string,
  version: number,
  extension = ".bin",
): string {
  const safeExt =
    /^\.[a-z0-9]{1,12}$/i.test(extension) ? extension.toLowerCase() : ".bin";
  return `w/${workspaceId}/d/${documentId}/v${version}${safeExt}`;
}

export function extractedTextObjectKey(
  workspaceId: string,
  documentId: string,
  version: number,
): string {
  return `w/${workspaceId}/d/${documentId}/v${version}.extracted.txt`;
}

export function attemptAttachmentKey(
  workspaceId: string,
  attemptId: string,
  itemId: string,
): string {
  return `w/${workspaceId}/a/${attemptId}/${itemId}`;
}

// --- Stage 3: Quizzes, Attempts, Analytics & OAuth 2.1 ---

export type AttemptStatus =
  "in_progress" | "submitted" | "ai_draft" | "graded" | "returned";

export type GradedBy = "pending" | "auto" | "self" | "mcp_ai_draft" | "teacher";

export type QuestionConfidence = "sure" | "unsure" | "guessed";

export interface AttemptWorkAttachment {
  id: string;
  questionId: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  url: string;
  uploadedAt: string;
}

export interface QuizDocumentResponse {
  document: DocumentMetadata;
  quiz: import("./quiz").QuizDocumentV1 | import("./quiz").PublicQuizDocumentV1;
  solutionsStripped: boolean;
  attempts?: QuizAttemptSummary[];
}

export interface QuizAttemptSummary {
  id: string;
  workspaceId: string;
  documentId: string;
  documentTitle?: string;
  documentVersion: number;
  userId: string;
  assignmentId: string | null;
  mode: import("./quiz").QuizMode;
  status: AttemptStatus;
  startedAt: string;
  submittedAt: string | null;
  durationSec: number | null;
  autoScore: number;
  manualScore: number;
  finalScore: number;
  maxScore: number;
  scorePercent: number;
  overallFeedback: string | null;
  version: number;
  updatedAt: string;
}

export interface QuizAttemptItemRecord {
  attemptId: string;
  questionId: string;
  questionType: import("./quiz").Tier1QuestionType;
  topic: string | null;
  difficulty: import("./quiz").QuizDifficulty | null;
  response: unknown;
  isCorrect: boolean | null;
  pointsAwarded: number;
  maxPoints: number;
  gradedBy: GradedBy;
  feedback: string | null;
  confidence?: QuestionConfidence | null;
  attachments?: AttemptWorkAttachment[];
  answeredAt: string;
}

export interface AiTutorDeepLinks {
  prompt: string;
  claudeUrl: string;
  chatgptUrl: string;
  geminiUrl?: string;
}

export interface QuizAttemptDetail extends QuizAttemptSummary {
  answers: Record<string, unknown>;
  confidence?: Record<string, QuestionConfidence>;
  attachments?: Record<string, AttemptWorkAttachment[]>;
  items: QuizAttemptItemRecord[];
  quiz: import("./quiz").QuizDocumentV1 | import("./quiz").PublicQuizDocumentV1;
  solutionsStripped: boolean;
  pendingManualCount: number;
  luckyGuessCount?: number;
  deepLinks: AiTutorDeepLinks | null;
}

export interface QuizAttemptList {
  attempts: QuizAttemptSummary[];
}

export interface MissedQuestionItem {
  attemptId: string;
  documentId: string;
  documentTitle: string;
  subject: string | null;
  tags: string[];
  questionId: string;
  questionType: string;
  topic: string | null;
  difficulty: string | null;
  prompt: string | null;
  lastResponse: unknown;
  solutionSummary: unknown;
  userAnswerText: string | null;
  correctAnswerText: string | null;
  explanation: string | null;
  selectedOptionExplanation: string | null;
  hint: string | null;
  rubric: string[];
  pointsAwarded: number;
  maxPoints: number;
  feedback: string | null;
  confidence?: QuestionConfidence | null;
  answeredAt: string;
}

export interface MistakeBankResponse {
  mistakes: MissedQuestionItem[];
  totalCount: number;
  strugglingFlashcards?: import("./deck").StrugglingFlashcardItem[];
}

export interface SubjectMasterySummary {
  subject: string;
  answered: number;
  correct: number;
  accuracyPercent: number;
  topicCount: number;
  missedCount: number;
  tags: string[];
  lastStudiedAt: string;
  status: "weak" | "developing" | "strong";
}

export interface TopicMasterySummary {
  topic: string;
  subject: string;
  tags: string[];
  answered: number;
  correct: number;
  missedCount: number;
  accuracyPercent: number;
  recentAccuracyPercent: number | null;
  deltaPercent: number | null;
  lastAnsweredAt: string | null;
  status: "weak" | "developing" | "strong";
}

export interface AttemptTrajectoryPoint {
  attemptId: string;
  documentId: string;
  documentTitle: string;
  subject: string | null;
  tags: string[];
  scorePercent: number;
  finalScore: number;
  maxScore: number;
  submittedAt: string;
}

export interface GrowthTagSummary {
  tag: string;
  count: number;
}

export type ExamStatus = "upcoming" | "completed" | "archived";
export type ExamTopicStatus = "unpracticed" | "weak" | "developing" | "strong";

export interface ExamSyllabusTopicDetail {
  id: string;
  examId: string;
  title: string;
  description: string | null;
  marksWeight: number | null;
  effectiveMarks: number | null;
  sortOrder: number;
  isCovered: boolean;
  attemptedQuestions: number;
  correctQuestions: number;
  unresolvedMistakes: number;
  masteryPercent: number | null;
  status: ExamTopicStatus;
  potentialMarksGain: number | null;
  priorityScore: number;
  lastAnsweredAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ExamPriorityTopic {
  topicId: string;
  title: string;
  status: ExamTopicStatus;
  masteryPercent: number | null;
  marksWeight: number | null;
  effectiveMarks: number | null;
  potentialMarksGain: number | null;
  unresolvedMistakes: number;
}

export interface ExamReadinessSummary {
  id: string;
  folderId: string;
  spaceName: string;
  title: string;
  examDate: string | null;
  daysUntilExam: number | null;
  totalMarks: number | null;
  weightPercent: number | null;
  status: ExamStatus;
  totalTopicsCount: number;
  coveredTopicsCount: number;
  practicedTopicsCount: number;
  unpracticedTopicsCount: number;
  readinessPercent: number | null;
  estimatedMarks: number | null;
  potentialMarksGain: number | null;
  topPriorityTopics: ExamPriorityTopic[];
}

export interface ExamRubricDocumentSummary {
  id: string;
  title: string;
  filename: string;
  kind: DocumentKind;
  mimeType: string | null;
  appUrl: string;
}

export interface ExamDetail extends ExamReadinessSummary {
  rubricNotes: string | null;
  rubricDocumentId: string | null;
  rubricDocument: ExamRubricDocumentSummary | null;
  visibility: DocumentVisibility;
  cloneCount: number;
  sharedDocumentIds: string[];
  shareUrl: string;
  topics: ExamSyllabusTopicDetail[];
  deepLinks: AiTutorDeepLinks;
  createdAt: string;
  updatedAt: string;
}

export interface SharedExamPackTopic {
  id: string;
  title: string;
  description: string | null;
  marksWeight: number | null;
  sortOrder: number;
}

export interface SharedExamPackMaterial {
  id: string;
  title: string;
  filename: string;
  kind: DocumentKind;
  subject: string | null;
  questionCount: number | null;
  sizeBytes: number;
  mimeType: string | null;
  visibility: DocumentVisibility;
  publicPath: string | null;
}

export interface PublicSharedExamPackResponse {
  exam: {
    id: string;
    title: string;
    spaceName: string;
    examDate: string | null;
    daysUntilExam: number | null;
    totalMarks: number | null;
    weightPercent: number | null;
    rubricNotes: string | null;
    status: ExamStatus;
    cloneCount: number;
    topics: SharedExamPackTopic[];
  };
  materials: SharedExamPackMaterial[];
}

export interface CloneExamPackResponse {
  exam: ExamDetail;
  folder: FolderRecord;
  clonedDocuments: DocumentMetadata[];
  sourceExamId: string;
}

export interface ExamListResponse {
  exams: ExamDetail[];
}

export interface GrowthSummaryResponse {
  windowDays: number;
  totals: {
    attemptCount: number;
    gradedAttemptCount: number;
    avgScorePercent: number;
    recentScorePercent: number | null;
    scoreDeltaPercent: number | null;
    totalQuestionsAnswered: number;
    accuracyPercent: number;
  };
  pendingReviewCount: number;
  trajectory: AttemptTrajectoryPoint[];
  subjects: SubjectMasterySummary[];
  availableTags: GrowthTagSummary[];
  topicMastery: TopicMasterySummary[];
  weakTopics: string[];
  upcomingExams?: ExamReadinessSummary[];
}

export interface OAuthAuthorizeInfoResponse {
  clientId: string;
  clientName: string;
  clientUri: string | null;
  redirectUri: string;
  scopes: string[];
  resource: string;
  state: string | null;
  workspaces: WorkspaceMembershipSummary[];
}

export interface OAuthConnectedTokenSummary {
  id: string;
  clientId: string;
  clientName: string;
  workspaceId: string;
  scopes: string[];
  resource: string;
  expiresAt: string;
  lastUsedAt: string | null;
  createdAt: string;
}

export interface OAuthConnectedTokenList {
  tokens: OAuthConnectedTokenSummary[];
}

export function buildAiTutorDeepLinks(attemptId: string): AiTutorDeepLinks {
  const prompt = `Use the Bonsai MCP to fetch attempt ${attemptId}, grade my open-ended answers against the rubric, save feedback via save_attempt_feedback, and coach me on my weak spots.`;
  const encoded = encodeURIComponent(prompt);
  return {
    prompt,
    claudeUrl: `https://claude.ai/new?q=${encoded}`,
    chatgptUrl: `https://chatgpt.com/?q=${encoded}`,
    geminiUrl: "https://gemini.google.com/app",
  };
}

export function buildStarterQuizHandoffDeepLinks(input: {
  attemptId: string;
  spaceName?: string | null;
  spaceId?: string | null;
  personalTopic?: string | null;
}): AiTutorDeepLinks {
  const cleanTopic = input.personalTopic?.trim() || "";
  const cleanSpace = input.spaceName?.trim() || "my Space";
  const folderHint = input.spaceId ? ` (folderId: ${input.spaceId})` : "";
  const topicClause = cleanTopic
    ? `I just wrote that I'm preparing for "${cleanTopic}".`
    : `Check my Space "${cleanSpace}"${folderHint} for any uploaded notes or files.`;

  const prompt = [
    `Use the Bonsai MCP to fetch my warm-up quiz attempt ${input.attemptId}, leave a short encouraging coaching note via save_attempt_feedback (and award full credit for qs_q4),`,
    `then ${topicClause}`,
    `Finally, call create_quiz to create a tailored 5-question practice quiz (mix of MCQ and 1 short-answer question) inside "${cleanSpace}"${folderHint} so I can start practicing right away in Bonsai.`,
  ].join(" ");

  const encoded = encodeURIComponent(prompt);
  return {
    prompt,
    claudeUrl: `https://claude.ai/new?q=${encoded}`,
    chatgptUrl: `https://chatgpt.com/?q=${encoded}`,
    geminiUrl: "https://gemini.google.com/app",
  };
}

export function buildFlashcardCoachDeepLinks(input: {
  documentId: string;
  deckTitle: string;
  cardId: string;
  front: string;
  missReason?: string | null;
  missReasons?: ReadonlyArray<string> | null;
  userNote?: string | null;
}): AiTutorDeepLinks {
  const reasons =
    input.missReasons && input.missReasons.length > 0
      ? input.missReasons
      : input.missReason
        ? [input.missReason]
        : [];
  const reasonPart =
    reasons.length > 0
      ? ` (tagged as: ${reasons.map((r) => r.replace(/_/g, " ")).join(", ")})`
      : "";
  const notePart = input.userNote
    ? ` What I thought: "${input.userNote}".`
    : "";
  const prompt = `Use the Bonsai MCP to read flashcard deck ${input.documentId} ("${input.deckTitle}"), look at card ${input.cardId}${reasonPart}.${notePart} Explain the underlying concept clearly, point out where my mental model is off, and give me 2 quick check-for-understanding questions.`;
  const encoded = encodeURIComponent(prompt);
  return {
    prompt,
    claudeUrl: `https://claude.ai/new?q=${encoded}`,
    chatgptUrl: `https://chatgpt.com/?q=${encoded}`,
    geminiUrl: "https://gemini.google.com/app",
  };
}

export function buildExamStudyDeepLinks(input: {
  examId: string;
  examTitle: string;
  spaceName: string;
  daysUntilExam: number | null;
  rubricDocumentId?: string | null;
  topPriorities: ReadonlyArray<{
    title: string;
    potentialMarksGain: number | null;
    status: ExamTopicStatus;
  }>;
}): AiTutorDeepLinks {
  const countdown =
    input.daysUntilExam === null
      ? ""
      : input.daysUntilExam === 0
        ? " (today)"
        : input.daysUntilExam > 0
          ? ` (in ${input.daysUntilExam} ${input.daysUntilExam === 1 ? "day" : "days"})`
          : "";
  const rubricFilePart = input.rubricDocumentId
    ? ` Also call read_file for the attached rubric document ${input.rubricDocumentId}.`
    : "";
  const priorityPart =
    input.topPriorities.length > 0
      ? ` Prioritize my highest mark-gain topics: ${input.topPriorities
          .slice(0, 3)
          .map((p) =>
            p.potentialMarksGain !== null
              ? `${p.title} (+${p.potentialMarksGain} marks)`
              : `${p.title} (${p.status})`,
          )
          .join(", ")}.`
      : "";
  const prompt = `Use the Bonsai MCP to call list_exams with examId ${input.examId} ("${input.examTitle}" in ${input.spaceName}${countdown}) and get_space_context for "${input.spaceName}".${rubricFilePart} Review the exam rubric and syllabus, identify where I can gain the most marks, and generate a rubric-aligned practice quiz targeting my weakest/unpracticed topics.${priorityPart}`;
  const encoded = encodeURIComponent(prompt);
  return {
    prompt,
    claudeUrl: `https://claude.ai/new?q=${encoded}`,
    chatgptUrl: `https://chatgpt.com/?q=${encoded}`,
    geminiUrl: "https://gemini.google.com/app",
  };
}

// --- Stage 4: Monetization, Billing & Entitlements ---

export type BillingProviderName = "stripe" | "paddle" | "polar";
export type BillingCycle = "monthly" | "annual" | "semester_pass";
export type SubscriptionStatus =
  "active" | "trialing" | "past_due" | "canceled" | "expired";
export type CheckoutPlanId =
  | "bloom_monthly"
  | "bloom_annual"
  | "bloom_semester_pass"
  | "centre_monthly"
  | "centre_annual";

export type WorkspaceSampleFeature =
  "exam_runs" | "retry_drills" | "pdf_exports";

export interface WorkspaceFeatureUsageSummary {
  examRunsUsed: number;
  retryDrillsUsed: number;
  pdfExportsUsed: number;
}

export interface PdfExportAllowanceResponse {
  allowed: true;
  used: number;
  limit: number | null;
  remaining: number | null;
  watermark: boolean;
}

export interface WorkspaceEntitlementsSummary {
  tier: PlanTier;
  maxDocuments: number;
  maxHtmlBytes: number;
  maxFileBytes: number;
  maxStorageBytes: number;
  maxStateBytes: number;
  maxCloudSyncedDocs: number | null;
  maxVersionHistory: number;
  canRestoreVersions: boolean;
  canUsePasscodeLinks: boolean;
  canUseExamMode: boolean;
  maxExamRuns: number | null;
  canUseMistakeBank: boolean;
  maxRetryDrills: number | null;
  canUseGrowthAnalytics: boolean;
  canUseMcpGrowthTools: boolean;
  canExportPdf: boolean;
  maxPdfExports: number | null;
  pdfExportWatermark: boolean;
  maxApiKeys: number;
  seatLimit: number;
}

export interface SubscriptionSummary {
  id: string;
  workspaceId: string;
  provider: BillingProviderName;
  planTier: PlanTier;
  billingCycle: BillingCycle;
  status: SubscriptionStatus;
  seatLimit: number;
  currentPeriodStart: string;
  currentPeriodEnd: string;
  cancelAtPeriodEnd: boolean;
  updatedAt: string;
}

export interface WorkspaceUsageSummary extends WorkspaceFeatureUsageSummary {
  documentCount: number;
  storageUsedBytes: number;
  cloudSyncedDocCount: number;
  activeApiKeyCount: number;
}

export interface BillingPlanOffer {
  id: CheckoutPlanId;
  tier: PlanTier;
  billingCycle: BillingCycle;
  name: string;
  priceCents: number;
  currency: "usd";
  intervalLabel: string;
  badge?: string;
  available: boolean;
}

export interface BillingStatusResponse {
  workspaceId: string;
  workspaceName: string;
  workspaceType: WorkspaceType;
  planTier: PlanTier;
  entitlements: WorkspaceEntitlementsSummary;
  usage: WorkspaceUsageSummary;
  subscription: SubscriptionSummary | null;
  stripeConfigured: boolean;
  canManageBilling: boolean;
  offers: BillingPlanOffer[];
}

export interface CheckoutSessionResponse {
  url: string;
  sessionId: string;
}

export type ConfirmCheckoutStatus = "activated" | "pending" | "expired";

export interface ConfirmCheckoutResponse {
  status: ConfirmCheckoutStatus;
  alreadyActive: boolean;
  billing: BillingStatusResponse;
}

export interface PortalSessionResponse {
  url: string;
}

export interface DeckDocumentResponse {
  document: DocumentMetadata;
  deck: import("./deck").DeckDocumentV1;
  progress: Record<string, import("./deck").FlashcardProgressRecord>;
  stats: import("./deck").DeckStatsSummary;
}

export interface ReviewFlashcardResponse {
  documentId: string;
  cardId: string;
  rating: import("./deck").FlashcardRating;
  progress: import("./deck").FlashcardProgressRecord;
  nextIntervals: import("./deck").FlashcardIntervalPreview;
  stats: import("./deck").DeckStatsSummary;
}

export interface DueFlashcardItem {
  documentId: string;
  deckTitle: string;
  subject: string | null;
  folderId: string | null;
  card: import("./deck").FlashcardItem;
  progress: import("./deck").FlashcardProgressRecord;
  nextIntervals: import("./deck").FlashcardIntervalPreview;
}

export interface DueFlashcardsResponse {
  totalDue: number;
  totalNew: number;
  returned: number;
  cards: DueFlashcardItem[];
  decks: Array<{
    documentId: string;
    title: string;
    subject: string | null;
    folderId: string | null;
    totalCards: number;
    dueNow: number;
    newCount: number;
    masteredCount: number;
  }>;
}

export type FileAnnotationKind = "bookmark" | "highlight" | "note";
export type FileAnnotationColor = "amber" | "green" | "blue" | "pink" | "purple";

export interface NormalizedAnnotationRect {
  /** Normalized left coordinate (0..1 relative to page width) */
  x: number;
  /** Normalized top coordinate (0..1 relative to page height) */
  y: number;
  /** Normalized width (0..1 relative to page width) */
  w: number;
  /** Normalized height (0..1 relative to page height) */
  h: number;
}

export interface FileAnnotationRecord {
  id: string;
  workspaceId: string;
  documentId: string;
  userId: string;
  kind: FileAnnotationKind;
  pageNumber: number | null;
  label: string | null;
  quote: string | null;
  note: string | null;
  color: FileAnnotationColor;
  charStart: number | null;
  charEnd: number | null;
  rects: NormalizedAnnotationRect[];
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

export interface FileAnnotationSummary {
  total: number;
  bookmarks: number;
  highlights: number;
  notes: number;
  flaggedPages: number[];
}

export interface FileAnnotationListResponse {
  documentId: string;
  annotations: FileAnnotationRecord[];
  summary: FileAnnotationSummary;
}

export interface WorkspaceAnnotationItem extends FileAnnotationRecord {
  documentTitle: string;
  filename: string;
  folderId: string | null;
  subject: string | null;
  appUrl: string;
}

export interface WorkspaceAnnotationListResponse {
  annotations: WorkspaceAnnotationItem[];
  summary: FileAnnotationSummary;
}

export type * from "./quiz";
export type * from "./deck";
export type * from "./ai-bridge";

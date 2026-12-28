// Shapes of the API responses this app reads (from /openapi/v1.json).
export type Page<T> = { items: T[]; page: number; pageSize: number; totalCount: number };
export type Ref = { id: string; name: string };

export type Me = { id: string; full_name: string; email: string | null; phone: string | null; date_of_birth: string | null; row_version: number };
export type Organization = {
  id: string; name: string; code: string; org_type: string; status: string; member_status: string; roles: string[];
};

export type Member = {
  user_id: string; full_name: string; email: string | null; status: string;
  roles: { member_role_id: string; role_code: string; branch_id: string | null }[]; joined_at: string;
};
export type Invitation = {
  id: string; email: string; full_name: string | null; invite_type: string; role_code: string; branch_id: string | null;
  status: string; expires_at: string; created_at: string; inviter_name: string | null;
};
export type CreatedInvitation = { id: string; status: string; expires_at: string; token: string };
export type InvitationPreview = {
  organization_name: string; role_code: string; invite_type: string; invited_email_masked: string;
  inviter_name: string | null; expires_at: string;
};
export type Department = {
  id: string; name: string; subject_id: string; branch_id: string | null; status: string; head_name: string | null;
  member_count: number; my_position: string | null; row_version: number;
};
export type DepartmentMember = { user_id: string; full_name: string; position: string; joined_on: string; is_active: boolean };
export type DepartmentDetail = Pick<Department, "id" | "name" | "subject_id" | "branch_id" | "status" | "row_version" | "my_position"> & {
  can_manage: boolean; members: DepartmentMember[];
};

export type SchoolYear = {
  id: string; name: string; start_date: string; end_date: string; status: string; is_current: boolean;
  description: string | null; terms: { id: string; term_no: number; name: string; start_date: string; end_date: string }[];
  class_count: number; row_version: number;
};

export type ClassItem = {
  id: string; name: string; code: string; school_year_id: string; status: string; homeroom_teacher: Ref | null;
  student_count: number; grade_level_id: string | null; row_version: number;
};
export type Teacher = { user_id: string; name: string; role_in_class: string; assigned_from: string };
export type Schedule = {
  id: string; day_of_week: number; start_time: string; end_time: string; room: string | null;
  effective_from: string; effective_to: string | null; time_zone: string; row_version: number;
};
export type ClassDetail = {
  id: string; name: string; code: string; status: string; grade_level_id: string | null;
  school_year: { id: string; name: string } | null; start_date: string | null; end_date: string | null;
  capacity: number | null; description: string | null; student_count: number; teachers: Teacher[];
  schedule_summary: Schedule[]; row_version: number;
};
export type RosterItem = { student_id: string; full_name: string; student_code: string; enrollment_status: string; enrolled_at: string };
export type HistoryPage = {
  items: { at: string; actor: Ref | null; action: string; user: Ref; note: string | null }[];
  next_cursor: string | null;
};

export type StudentItem = {
  id: string; full_name: string; username: string | null; student_code: string; status: string;
  date_of_birth: string | null; classes: Ref[];
};
export type Student = StudentItem & {
  user_id: string;
  grade_level_id: string | null; school_name: string | null; notes: string | null; consent_status: string; row_version: number;
};
export type CreatedStudent = { id: string; student_code: string; username: string | null; temporary_password: string | null };
export type StudentGroup = { id: string; name: string; description: string | null; class_id: string | null; member_count: number; row_version: number };

export type GradeLevel = { id: string; code: string; name: string };

export type Level = { id: string; code: string; name: string };
export type Subject = { id: string; code: string; name: string };
export type QuestionItem = {
  id: string; code: string | null; question_type: string; status: string; visibility: string; excerpt: string;
  grade_level: Level | null; cognitive_level: Level | null; difficulty: number | null; default_score: number; tags: string[]; updated_at: string;
};
export type CurriculumItem = { id: string; code: string; name: string; grade_level_id: string | null; status: string; source: "PLATFORM" | "ORGANIZATION"; node_count: number; version: number };
export type CurriculumNode = { id: string; parent_id: string | null; name: string; sort_order: number; depth: number; is_active: boolean; grade_level_id?: string | null };
export type ImportSummary = { created: number; updated: number; skipped: number; unchanged: number; missing: number; errors: number };
export type ImportRun = {
  import_id: string; status: "SUCCEEDED" | "FAILED"; mode: "DRY_RUN" | "APPLY"; on_conflict: string; file_name: string | null;
  created_at: string; created_by_name?: string | null; summary: ImportSummary;
};
export type ImportResult = ImportRun & {
  errors: { row: number; code: string; field: string; message: string }[];
  changes: { row: number; action: "CREATE" | "UPDATE" | "SKIP"; code: string; name: string; old_name: string | null; fields: string[] }[];
  tree_version: string | null;
};
export type NodeRef = { id: string; curriculum_id: string; name: string | null; is_primary: boolean };

export type Question = {
  id: string; code: string | null; question_type: string; status: string; visibility: string; subject_id: string;
  grade_level: Level | null; cognitive_level: Level | null; difficulty: number | null; default_score: number; tags: string[];
  nodes: NodeRef[]; can_edit: boolean; current_version_no: number; latest_version_no: number; row_version: number;
  version: { version_no: number; content: QuestionContent };
};
export type QuestionContent = {
  schema_version: number;
  blocks: import("./blocks").Block[];
  options?: { key: string; blocks: import("./blocks").Block[] }[];
  statements?: { key: string; blocks: import("./blocks").Block[] }[];
  [key: string]: unknown;
};
export type AnswerKey = {
  correct_option_keys?: string[];
  statement_truth?: Record<string, boolean>;
  accepted_answers?: { value: string; match: string; tolerance?: number | null }[];
  grading_guide_blocks?: import("./blocks").Block[];
  solution_blocks?: import("./blocks").Block[];
  reference_solution_blocks?: import("./blocks").Block[];
  [key: string]: unknown;
};

// Assessment, assignment and attempt shapes (design 10.17 to 10.24).
export type Named = { id: string; name: string };
export type MyHomeworkItem = {
  assignment_id: string; assessment_id: string; title: string; class: Named | null; open_at: string; due_at: string | null;
  close_at: string | null; recipient_status: string; attempts_used: number; max_attempts: number; attempts_remaining: number;
  can_start: boolean; in_progress_attempt_id?: string | null; latest_attempt?: { id: string; submitted_at: string | null } | null;
  result: { released: boolean; score?: number | null; max_score: number };
};
export type MyHomeworkDetail = {
  homework: MyHomeworkItem; description: string | null; item_count: number; total_score: number; duration_minutes: number | null;
  allow_late: boolean; late_penalty_percent: number; result_release: string; server_now: string;
};
type Choice = { blocks: import("./blocks").Block[] };
export type AttemptItem = {
  attempt_item_id: string; position: number; section?: { title: string | null; index: number } | null; question_type: string;
  max_score: number; content: { blocks: import("./blocks").Block[] };
  options?: (Choice & { option_id: string })[]; statements?: (Choice & { statement_id: string })[];
  is_flagged?: boolean;
  /** ESSAY only, when the question says so (design 10.18). */
  answer_modes?: string[]; max_attachments?: number;
};
export type Attempt = {
  id: string; assignment_id?: string; status: string; session_id?: string; server_now: string; deadline_at: string | null;
  submitted_at?: string | null; assessment?: { id: string; title: string };
  kind?: string; policy?: { navigation?: string; show_timer?: boolean; autosave_debounce_ms?: number; takeover_policy?: string; max_attachments_per_item?: number; instant_feedback?: boolean };
  /** PRACTICE with instant feedback: the questions already checked, with their answers and solutions. */
  checked_items?: Checked[];
  items?: AttemptItem[];
  saved_answers?: import("./attempt-queue").ServerAnswer[];
};
export type Checked = Pick<ReviewItem, "attempt_item_id" | "is_correct" | "awarded_score" | "correct_answer_view" | "solution_blocks">;
export type ResultSummary = {
  attempt_id: string; assignment: { id: string; title: string; kind: string }; status: string; submitted_at: string | null;
  is_late: boolean; released: boolean; release_policy?: string; expected_release_at?: string | null; released_at?: string;
  score?: number; max_score?: number; percent?: number; teacher_feedback?: string | null; review_available?: boolean;
};
export type ReviewItem = AttemptItem & {
  your_answer?: Record<string, unknown> | null; is_correct?: boolean | null; awarded_score?: number | null;
  teacher_feedback?: string | null;
  /** The answer's photos with signed URLs, when the API sends them; otherwise only the file ids in your_answer. */
  correct_answer_view?: { option_ids?: string[]; statements?: { statement_id: string; value: boolean }[]; values?: string[]; latex?: string; text?: string };
  solution_blocks?: import("./blocks").Block[];
  regrade_request?: { id: string; status: string; reason: string; decision_note: string | null; created_at: string } | null;
};

export type Review = {
  show_own_answers: boolean; show_correctness: boolean; show_correct_answer: boolean; show_solution: boolean;
  show_teacher_feedback: boolean; show_to_parents: boolean;
};
/** The policy document of design 9.5.7a. It is sent back whole, so keys this app does not show are kept. */
export type Policy = {
  duration_minutes: number | null; max_attempts: number; scoring_rule: string; allow_late: boolean; late_penalty_percent: number;
  shuffle_questions: boolean; shuffle_options: boolean; result_release: string; review: Review; [key: string]: unknown;
};
export type AssessmentListItem = {
  id: string; title: string; status: string; version_no: number; item_count: number; total_score: number;
  assigned_count: number; updated_at: string;
};
export type AssessmentItem = { id: string; question_id: string; question_version_no: number; question_type: string; score: number; content: QuestionContent };
export type Assessment = {
  id: string; title: string; description: string | null; status: string; subject_id: string; grade_level_id: string | null;
  policy: Policy; version_no: number; item_count: number; total_score: number; row_version: number;
  sections: { title: string | null; instructions?: unknown; items: AssessmentItem[] }[];
};
export type Preview = {
  title: string; total_score: number;
  sections: { title: string | null; items: { item_id: string; position: number; question_type: string; score: number; content: QuestionContent }[] }[];
};
export type AssignmentListItem = {
  assignment_id: string; assessment_id: string; title: string; class_names: string[]; status: string; open_at: string;
  due_at: string | null; close_at: string | null; recipient_count: number; submitted_count: number; pending_grading_count: number;
};
export type Assignment = {
  assignment_id: string; assessment_id: string; title: string; class_names: string[]; status: string; open_at: string;
  due_at: string | null; close_at: string | null; recipient_count: number; policy: Policy; row_version: number;
  progress: { assigned: number; in_progress: number; submitted: number; late_submitted: number; missed: number; excused: number };
};
export type Recipient = {
  recipient_id: string; student: Named; class?: Named | null; status: string; attempt_count: number;
  latest_attempt?: { submitted_at: string | null; score?: number | null } | null;
  extension?: { effective_due_at: string | null; effective_close_at: string | null; extra_minutes: number; extra_attempts: number } | null;
};

export type FileRef = { file_id: string; url?: string; thumb_url?: string };

// Grading (design 10.23).
export type GradingQueueItem = {
  attempt_item_id: string; attempt_id: string; assignment: { id: string; title: string }; class?: Named | null; student: Named;
  question: { position: number; question_type: string; excerpt: string }; max_score: number; grading_status: string;
  submitted_at: string | null; attachment_count: number; claimed_by?: Named | string | null;
};
export type Grade = { score: number | null; feedback?: string | null; row_version: number; graded_by?: Named | null; graded_at?: string | null };
export type GradingItem = {
  attempt_item_id: string;
  attempt: { id: string; status: string; student: Named; submitted_at: string | null };
  question: { question_type: string; max_score: number; content: { blocks: import("./blocks").Block[] } };
  student_answer: { latex?: string | null; text?: string | null; attachments?: FileRef[] } | null;
  reference?: { reference_solution_blocks?: import("./blocks").Block[]; grading_guide_blocks?: import("./blocks").Block[] } | null;
  grade: Grade | null;
  claim?: { claimed_by: Named | string | null; lease_expires_at: string | null } | null;
};
export type ReleaseReply = { released: number; skipped: { attempt_id: string; reason: string }[] };

export type Notice = {
  id: string; type: string; title: string; body: string; created_at: string; read_at: string | null;
  data?: { assignment_id?: string; attempt_id?: string; deep_link?: string } | null;
};
export type NoticePage = { items: Notice[]; next_cursor: string | null };

export type TotpStatus = { status: "NONE" | "PENDING" | "ACTIVE"; recovery_codes_remaining: number; required: boolean };
export type TotpSecret = { otpauth_uri: string; secret_base32: string };
export type TotpProof = { code: string } | { recovery_code: string };

// Practice, blueprint and regrade requests (design 10.20, 10.17, 10.23).
export type PracticeConfig = {
  enabled: boolean; allowed_banks: string[]; max_questions_per_session: number; daily_session_limit: number | null;
  sessions_today?: number; duration_minutes_max: number; instant_feedback_default: boolean; allowed_question_types: string[]; row_version: number;
};
export type PracticeSession = {
  session_id: string; attempt_id: string; status: string; created_at: string; finished_at: string | null;
  criteria: { requested_count: number; actual_count: number; warnings?: { code: string }[] };
  question_count: number; answered_count: number; score: number | null; max_score: number | null; nodes: Named[];
};
export type Shortfall = { rule_index: number; requested: number; available: number };
export type Generated = { applied: boolean; seed: number; items: { rule_index: number; question_type: string; score: number }[]; shortfalls: Shortfall[] };
export type RegradeRow = {
  id: string; attempt_id: string; attempt_item_id: string; assignment: { id: string; title: string; kind: string }; student: Named;
  reason: string; status: string; score: number | null; max_score: number; decision_note: string | null; created_at: string;
};

// Every status shows text and a symbol, never color alone (design 7.2).
export type Tone = "info" | "success" | "warning" | "danger" | "neutral";
export type Status = { label: string; icon: string; tone: Tone };

const s = (label: string, icon: string, tone: Tone): Status => ({ label, icon, tone });

export const CLASS_STATUS: Record<string, Status> = {
  DRAFT: s("Nháp", "✎", "neutral"),
  ACTIVE: s("Đang hoạt động", "●", "success"),
  COMPLETED: s("Đã kết thúc", "✓", "info"),
  ARCHIVED: s("Lưu trữ", "⊘", "neutral"),
};
/** Allowed class transitions, as the API enforces them. */
export const CLASS_NEXT: Record<string, { to: string; label: string }[]> = {
  DRAFT: [{ to: "ACTIVE", label: "Mở lớp" }, { to: "ARCHIVED", label: "Lưu trữ" }],
  ACTIVE: [{ to: "COMPLETED", label: "Kết thúc lớp" }, { to: "ARCHIVED", label: "Lưu trữ" }],
  COMPLETED: [{ to: "ACTIVE", label: "Mở lại lớp" }, { to: "ARCHIVED", label: "Lưu trữ" }],
  ARCHIVED: [{ to: "ACTIVE", label: "Mở lại lớp" }],
};
export const YEAR_STATUS: Record<string, Status> = {
  PLANNED: s("Dự kiến", "○", "neutral"),
  ACTIVE: s("Đang diễn ra", "●", "success"),
  CLOSED: s("Đã đóng", "⊘", "neutral"),
};
export const STUDENT_STATUS: Record<string, Status> = {
  ACTIVE: s("Đang học", "●", "success"),
  INACTIVE: s("Tạm nghỉ", "‖", "warning"),
  GRADUATED: s("Đã tốt nghiệp", "✓", "info"),
};
export const ENROLLMENT_STATUS: Record<string, Status> = {
  ACTIVE: s("Đang học", "●", "success"),
  TRANSFERRED_OUT: s("Đã chuyển lớp", "→", "neutral"),
  WITHDRAWN: s("Đã rút", "⊘", "neutral"),
  COMPLETED: s("Đã hoàn thành", "✓", "info"),
};
export const QUESTION_STATUS: Record<string, Status> = {
  DRAFT: s("Nháp", "✎", "neutral"),
  IN_REVIEW: s("Chờ duyệt", "⌛", "warning"),
  PUBLISHED: s("Đã xuất bản", "✓", "success"),
  ARCHIVED: s("Lưu trữ", "⊘", "neutral"),
};
export const QUESTION_TYPE: Record<string, string> = {
  SINGLE_CHOICE: "Một đáp án đúng",
  MULTIPLE_CHOICE: "Nhiều đáp án đúng",
  TRUE_FALSE: "Đúng / Sai",
  FILL_IN: "Điền khuyết",
  SHORT_ANSWER: "Trả lời ngắn",
  ESSAY: "Tự luận",
};

export const PRACTICE_STATUS: Record<string, Status> = {
  IN_PROGRESS: s("Đang làm", "✎", "info"),
  FINISHED: s("Đã xong", "✓", "success"),
};
export const REGRADE_STATUS: Record<string, Status> = {
  OPEN: s("Đang chờ giáo viên", "⌛", "warning"),
  ACCEPTED: s("Đã chấm lại", "✓", "success"),
  REJECTED: s("Giữ nguyên điểm", "⊘", "neutral"),
};

export const RECIPIENT_STATUS: Record<string, Status> = {
  ASSIGNED: s("Chưa làm", "○", "neutral"),
  IN_PROGRESS: s("Đang làm", "✎", "info"),
  SUBMITTED: s("Đã nộp", "✓", "success"),
  LATE_SUBMITTED: s("Nộp trễ", "✓", "warning"),
  MISSED: s("Không nộp", "✗", "danger"),
  EXCUSED: s("Được miễn", "⊘", "neutral"),
  REMOVED: s("Đã gỡ", "⊘", "neutral"),
};
export const ASSIGNMENT_STATUS: Record<string, Status> = {
  SCHEDULED: s("Chưa mở", "⌛", "neutral"),
  OPEN: s("Đang mở", "●", "success"),
  CLOSED: s("Đã đóng", "⊘", "neutral"),
  CANCELLED: s("Đã hủy", "✗", "danger"),
};
export const ASSESSMENT_STATUS: Record<string, Status> = {
  DRAFT: s("Nháp", "✎", "neutral"),
  PUBLISHED: s("Đã xuất bản", "✓", "success"),
  ARCHIVED: s("Lưu trữ", "⊘", "neutral"),
};

export const WEEKDAYS = ["Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy", "Chủ nhật"];
export const TEACHER_ROLE: Record<string, string> = { HOMEROOM: "Chủ nhiệm", TEACHER: "Giáo viên", ASSISTANT: "Trợ giảng" };
export const HISTORY_ACTION: Record<string, string> = {
  ENROLLED: "Ghi danh",
  WITHDRAWN: "Rút khỏi lớp",
  TRANSFERRED_OUT: "Chuyển đi",
  TRANSFERRED_IN: "Chuyển đến",
  ASSIGNED: "Phân công giáo viên",
  UNASSIGNED: "Thôi phân công",
  ROLE_CHANGED: "Đổi vai trò",
  COMPLETED: "Hoàn thành",
};

/** A pure date (YYYY-MM-DD) is shown as written; a timestamp is shown on the day it falls on locally. */
export const date = (value: string | null) =>
  !value ? "—" : value.length === 10 ? value.split("-").reverse().join("/") : new Date(value).toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" });
export const dateTime = (value: string) => new Date(value).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" });

/** A timestamp as the value of a datetime-local input (the user's own time zone), and back. */
export const toLocalInput = (value: string | null | undefined) => {
  if (!value) return "";
  const d = new Date(value);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
export const fromLocalInput = (value: string) => (value ? new Date(value).toISOString() : null);
export const RESULT_RELEASE: Record<string, string> = {
  IMMEDIATE: "Ngay sau khi chấm",
  AFTER_DUE: "Sau hạn nộp",
  AFTER_CLOSE: "Sau khi đóng bài",
  MANUAL: "Khi tôi công bố",
};

export const ROLE: Record<string, string> = {
  OWNER: "Chủ sở hữu", ORGANIZATION_ADMIN: "Quản trị trường", ACADEMIC_MANAGER: "Quản lý học vụ", BRANCH_MANAGER: "Quản lý cơ sở",
  TEACHER: "Giáo viên", TEACHING_ASSISTANT: "Trợ giảng", STUDENT: "Học sinh", PARENT: "Phụ huynh",
};
export const MEMBER_STATUS: Record<string, Status> = {
  ACTIVE: s("Đang hoạt động", "●", "success"),
  SUSPENDED: s("Tạm ngừng", "‖", "warning"),
  LEFT: s("Đã rời", "⊘", "neutral"),
  REMOVED: s("Đã gỡ", "⊘", "neutral"),
};
export const INVITATION_STATUS: Record<string, Status> = {
  PENDING: s("Đang chờ", "○", "info"),
  ACCEPTED: s("Đã tham gia", "✓", "success"),
  DECLINED: s("Đã từ chối", "✕", "warning"),
  EXPIRED: s("Hết hạn", "⊘", "neutral"),
  REVOKED: s("Đã thu hồi", "⊘", "neutral"),
};
export const DEPARTMENT_STATUS: Record<string, Status> = {
  ACTIVE: s("Đang hoạt động", "●", "success"),
  ARCHIVED: s("Lưu trữ", "⊘", "neutral"),
};
export const POSITION: Record<string, string> = { HEAD: "Tổ trưởng", DEPUTY: "Tổ phó", MEMBER: "Thành viên" };

// Change-password validation, matching kronos_frontend/app/(main)/settings/_components/ChangePassword.tsx:
// each PasswordInput is react-hook-form `required` (error "<label> is required", empty string fails), and only
// when all three are filled does onSubmit check that the two new passwords match (toast "New Passwords do not match").

export type PasswordForm = { currentPassword: string; newPassword1: string; newPassword2: string };
export type PasswordField = keyof PasswordForm;

export const PASSWORD_LABELS: Record<PasswordField, string> = {
  currentPassword: "Current Password",
  newPassword1: "New Password",
  newPassword2: "Re-Enter New Password",
};

export const MISMATCH = "New Passwords do not match";

export type PasswordCheck =
  | { ok: true }
  | { ok: false; fieldErrors: Partial<Record<PasswordField, string>> }
  | { ok: false; mismatch: string };

export function validatePasswordForm(f: PasswordForm): PasswordCheck {
  const fieldErrors: Partial<Record<PasswordField, string>> = {};
  for (const k of Object.keys(PASSWORD_LABELS) as PasswordField[]) {
    if (f[k] === "") fieldErrors[k] = `${PASSWORD_LABELS[k]} is required`;
  }
  if (Object.keys(fieldErrors).length) return { ok: false, fieldErrors };
  if (f.newPassword1 !== f.newPassword2) return { ok: false, mismatch: MISMATCH };
  return { ok: true };
}

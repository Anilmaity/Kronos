// Port of kronos_frontend/app/(main)/settings/_components/ChangePassword.tsx.
import React, { useState } from "react";
import { Pressable, View } from "react-native";
import { useMutation } from "@apollo/client";
import { Button, Card, Feather, Field } from "@/components/ui";
import { useTheme } from "@/lib/theme";
import { errorMessage, toast } from "@/lib/toast";
import { getSavedEmail, signIn } from "@/lib/session";
import { SESSION_REFRESHED } from "@/lib/apollo";
import { CHANGE_PASSWORD } from "@/graphql/settings";
import { PASSWORD_LABELS, validatePasswordForm, type PasswordField, type PasswordForm } from "./validate";

const EMPTY: PasswordForm = { currentPassword: "", newPassword1: "", newPassword2: "" };
const FIELDS = Object.keys(PASSWORD_LABELS) as PasswordField[];

function PasswordInput({ label, value, onChange, error, disabled }: { label: string; value: string; onChange: (v: string) => void; error?: string; disabled: boolean }) {
  const { c } = useTheme();
  const [show, setShow] = useState(false);
  return (
    <View>
      <Field label={label} value={value} onChangeText={onChange} error={error} editable={!disabled} secureTextEntry={!show} autoCapitalize="none" autoComplete="off" />
      <Pressable onPress={() => setShow((s) => !s)} accessibilityLabel={show ? "Hide password" : "Show password"} hitSlop={13} style={{ position: "absolute", right: 12, top: 34 }}>
        <Feather name={show ? "eye" : "eye-off"} size={18} color={c.text3} />
      </Pressable>
    </View>
  );
}

export function ChangePasswordCard() {
  const [form, setForm] = useState<PasswordForm>(EMPTY);
  const [errors, setErrors] = useState<Partial<Record<PasswordField, string>>>({});
  const [busy, setBusy] = useState(false);
  const [changePassword] = useMutation<{ ChangePassword: { Response: string | null } | null }>(CHANGE_PASSWORD);

  const submit = async () => {
    if (busy) return;
    const check = validatePasswordForm(form);
    if (!check.ok) {
      if ("mismatch" in check) toast.error(check.mismatch);
      else setErrors(check.fieldErrors);
      return;
    }
    setBusy(true);
    let keepForm = false;
    try {
      // The web sends the signed-in email from localStorage; the app's is in the session store.
      const email = await getSavedEmail();
      const res = await changePassword({ variables: { password: form.currentPassword, newPassword: form.newPassword1, email } });
      if (res.data?.ChangePassword?.Response === "Success") {
        toast.success("Password Changed Successfully");
        // App-only: auto-login re-uses the saved password, so sign in once with the new one to replace it.
        // If that fails, the next silent re-login sends the user to the sign-in screen.
        if (email) await signIn(email, form.newPassword1).catch(() => undefined);
      } else toast.error("Something went wrong in changing password");
    } catch (e) {
      const msg = errorMessage(e);
      // "Session refreshed, tap again": the change was NOT applied; keep the typed passwords so Save works again.
      keepForm = msg === SESSION_REFRESHED;
      toast.error(msg);
    } finally {
      setBusy(false);
      if (!keepForm) setForm(EMPTY); // the web resets the form after every submit
    }
  };

  return (
    <Card style={{ gap: 16 }}>
      {FIELDS.map((k) => (
        <PasswordInput
          key={k}
          label={PASSWORD_LABELS[k]}
          value={form[k]}
          error={errors[k]}
          disabled={busy}
          onChange={(v) => {
            setForm((f) => ({ ...f, [k]: v }));
            setErrors((e) => ({ ...e, [k]: undefined }));
          }}
        />
      ))}
      <Button title="Save" onPress={submit} loading={busy} />
    </Card>
  );
}

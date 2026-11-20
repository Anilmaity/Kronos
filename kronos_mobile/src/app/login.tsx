import React, { useEffect, useRef, useState } from "react";
import { Image, KeyboardAvoidingView, Linking, Pressable, ScrollView, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, Card, Feather, Field, T } from "@/components/ui";
import { space, useTheme } from "@/lib/theme";
import { getSavedEmail, signIn } from "@/lib/session";
import { useSession } from "@/lib/sessionContext";
import { WEB_URL } from "@/lib/config";

export default function Login() {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const { signOutReason } = useSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>(signOutReason);
  const passwordRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  useEffect(() => {
    getSavedEmail().then((e) => e && setEmail(e)).catch(() => {});
  }, []);

  const submit = async () => {
    if (busy) return;
    if (!email.trim() || !password) return setError("Enter your email and password.");
    setBusy(true);
    setError(undefined);
    try {
      const r = await signIn(email, password);
      // On success the session event swaps this screen for the app.
      if (!r.ok) setError(r.reason);
    } catch {
      setError("Can't reach Kronos. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView behavior="height" style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView
        contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: space.xl, paddingTop: insets.top + space.xl, gap: space.xl }}
        keyboardShouldPersistTaps="handled"
      >
        <View style={{ alignItems: "center", gap: space.md }}>
          <Image source={require("../../assets/brand/icon.png")} style={{ width: 72, height: 72, borderRadius: 18 }} />
          <T v="display">Kronos</T>
          <T tone="muted">Sign in once. The app keeps you signed in.</T>
        </View>
        <Card style={{ gap: space.lg }}>
          <Field
            label="Email"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            textContentType="emailAddress"
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => passwordRef.current?.focus()}
          />
          <View>
            <Field
              ref={passwordRef}
              label="Password"
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!show}
              autoComplete="current-password"
              textContentType="password"
              returnKeyType="go"
              onSubmitEditing={submit}
            />
            <Pressable
              onPress={() => setShow((s) => !s)}
              accessibilityLabel={show ? "Hide password" : "Show password"}
              hitSlop={10}
              style={{ position: "absolute", right: 12, top: 34 }}
            >
              <Feather name={show ? "eye-off" : "eye"} size={18} color={c.text3} />
            </Pressable>
          </View>
          {error ? (
            <T v="caption" tone="down">
              {error}
            </T>
          ) : null}
          <Button title="Sign in" onPress={submit} loading={busy} />
          <Button title="Forgot password?" variant="ghost" small onPress={() => Linking.openURL(`${WEB_URL}/forget-password`)} />
        </Card>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

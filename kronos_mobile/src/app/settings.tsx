// Port of kronos_frontend/app/(main)/settings/_components/main.tsx (Account security: change password),
// plus the app-only items: theme, open website, app version, sign out.
import React, { useEffect, useState } from "react";
import { Linking } from "react-native";
import Constants from "expo-constants";
import { Button, Card, ConfirmSheet, Divider, Feather, KV, ListItem, Screen, SectionHeader, Segmented, T } from "@/components/ui";
import { useTheme, type ThemeMode } from "@/lib/theme";
import { errorMessage, toast } from "@/lib/toast";
import { getSavedEmail, signOut } from "@/lib/session";
import { WEB_URL } from "@/lib/config";
import { ChangePasswordCard } from "@/features/settings/ChangePasswordCard";

const THEMES: { label: string; value: ThemeMode }[] = [
  { label: "System", value: "system" },
  { label: "Light", value: "light" },
  { label: "Dark", value: "dark" },
];

export default function Settings() {
  const { c, mode, setMode } = useTheme();
  const [email, setEmail] = useState<string | null>(null);
  const [confirmOut, setConfirmOut] = useState(false);
  const version = Constants.expoConfig?.version ?? "—";
  const build = Constants.expoConfig?.android?.versionCode;

  useEffect(() => {
    getSavedEmail()
      .then(setEmail)
      .catch(() => {});
  }, []);

  return (
    <Screen>
      <T v="caption" tone="muted">
        Account security
      </T>
      {email ? (
        <Card>
          <KV label="Signed in as" value={email} />
        </Card>
      ) : null}

      <SectionHeader title="Change password" />
      <ChangePasswordCard />

      <SectionHeader title="Appearance" />
      <Card>
        <T v="label" tone="secondary">
          Theme
        </T>
        <Segmented options={THEMES} value={mode} onChange={setMode} />
      </Card>

      <SectionHeader title="App" />
      <Card padded={false}>
        <ListItem
          icon="globe"
          title="Open website"
          subtitle={WEB_URL.replace(/^https?:\/\//, "")}
          onPress={() => Linking.openURL(WEB_URL).catch((e) => toast.error(errorMessage(e)))}
          chevron={false}
          right={<Feather name="external-link" size={18} color={c.text3} />}
        />
        <Divider style={{ marginLeft: 64 }} />
        <ListItem
          icon="info"
          title="Version"
          right={
            <T v="caption" tone="muted" num>
              {build != null ? `${version} (${build})` : version}
            </T>
          }
        />
      </Card>

      <Button title="Sign out" variant="danger" icon="log-out" onPress={() => setConfirmOut(true)} />
      <ConfirmSheet
        visible={confirmOut}
        onClose={() => setConfirmOut(false)}
        title="Sign out?"
        message="This removes your saved email, password and session from this phone. You will need to sign in again."
        confirmLabel="Sign out"
        danger
        onConfirm={() => signOut()}
      />
    </Screen>
  );
}

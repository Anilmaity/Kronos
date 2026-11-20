// Kronos mobile UI kit. Every screen builds from these so the app looks like one product.
// Colours come from useTheme() (the web's tv-tokens); never hard-code colours in screens.
import React, { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Switch,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Feather from "@expo/vector-icons/Feather";
import DateTimePicker from "@react-native-community/datetimepicker";
import { font, radius, space, TOUCH, useTheme, type Palette } from "@/lib/theme";
import { errorMessage, toast } from "@/lib/toast";

export type Tone = "primary" | "secondary" | "muted" | "up" | "down" | "accent" | "warn" | "onAccent";
export type IconName = React.ComponentProps<typeof Feather>["name"];

function toneColor(c: Palette, tone: Tone): string {
  switch (tone) {
    case "secondary":
      return c.text2;
    case "muted":
      return c.text3;
    case "up":
      return c.up;
    case "down":
      return c.down;
    case "accent":
      return c.accent;
    case "warn":
      return c.warn;
    case "onAccent":
      return c.onAccent;
    default:
      return c.text1;
  }
}

/** Colour tone for a signed number: >0 up, <0 down, 0/null muted. */
export function signTone(v: number | null | undefined): Tone {
  if (v == null || !Number.isFinite(v) || v === 0) return "muted";
  return v > 0 ? "up" : "down";
}

// ── Text ────────────────────────────────────────────────────────────────────
type TVariant = "display" | "title" | "heading" | "body" | "label" | "caption" | "overline";
const VARIANTS: Record<TVariant, TextStyle> = {
  display: { fontSize: font.xxl, fontWeight: "700", letterSpacing: -0.5 },
  title: { fontSize: font.xl, fontWeight: "700" },
  heading: { fontSize: font.lg, fontWeight: "600" },
  body: { fontSize: font.md },
  label: { fontSize: font.sm, fontWeight: "600" },
  caption: { fontSize: font.sm },
  overline: { fontSize: font.xs, fontWeight: "600", letterSpacing: 0.6, textTransform: "uppercase" },
};

export function T({
  v = "body",
  tone = "primary",
  num,
  style,
  ...rest
}: React.ComponentProps<typeof Text> & { v?: TVariant; tone?: Tone; /** tabular numerals */ num?: boolean }) {
  const { c } = useTheme();
  return (
    <Text
      {...rest}
      style={[VARIANTS[v], { color: toneColor(c, tone) }, num && { fontVariant: ["tabular-nums"] }, style]}
    />
  );
}

/** A signed money/number string coloured by the sign of `value`. Format `children` with the web's formatter. */
export function Pnl({ value, v = "body", style, children }: { value: number | null | undefined; v?: TVariant; style?: StyleProp<TextStyle>; children: React.ReactNode }) {
  return (
    <T v={v} tone={signTone(value)} num style={[{ fontWeight: "600" }, style]}>
      {children}
    </T>
  );
}

// ── Layout ──────────────────────────────────────────────────────────────────
export function Row({ gap = space.sm, align = "center", justify, wrap, style, children }: { gap?: number; align?: ViewStyle["alignItems"]; justify?: ViewStyle["justifyContent"]; wrap?: boolean; style?: StyleProp<ViewStyle>; children?: React.ReactNode }) {
  return <View style={[{ flexDirection: "row", alignItems: align, justifyContent: justify, gap, flexWrap: wrap ? "wrap" : "nowrap" }, style]}>{children}</View>;
}

export function Col({ gap = space.sm, style, children }: { gap?: number; style?: StyleProp<ViewStyle>; children?: React.ReactNode }) {
  return <View style={[{ gap }, style]}>{children}</View>;
}

/** Screen body: themed background, padding, optional pull-to-refresh. Use scroll={false} around a FlatList. */
export function Screen({
  scroll = true,
  refreshing = false,
  onRefresh,
  padded = true,
  style,
  children,
}: { scroll?: boolean; refreshing?: boolean; onRefresh?: () => void; padded?: boolean; style?: StyleProp<ViewStyle>; children?: React.ReactNode }) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const pad: ViewStyle = padded ? { padding: space.lg, gap: space.lg } : {};
  if (!scroll) return <View style={[{ flex: 1, backgroundColor: c.bg }, pad, style]}>{children}</View>;
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: c.bg }}
      contentContainerStyle={[pad, { paddingBottom: space.xxl + insets.bottom }, style]}
      refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={c.accent} colors={[c.accent]} progressBackgroundColor={c.surface} /> : undefined}
      keyboardShouldPersistTaps="handled"
    >
      {children}
    </ScrollView>
  );
}

export function Card({ onPress, padded = true, style, children }: { onPress?: () => void; padded?: boolean; style?: StyleProp<ViewStyle>; children?: React.ReactNode }) {
  const { c } = useTheme();
  const base: ViewStyle = { backgroundColor: c.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, padding: padded ? space.lg : 0, gap: space.sm };
  if (!onPress) return <View style={[base, style]}>{children}</View>;
  return (
    <Pressable onPress={onPress} android_ripple={{ color: c.accentSoft }} style={({ pressed }) => [base, pressed && { opacity: 0.85 }, style]}>
      {children}
    </Pressable>
  );
}

export function Divider({ style }: { style?: StyleProp<ViewStyle> }) {
  const { c } = useTheme();
  return <View style={[{ height: 1, backgroundColor: c.border }, style]} />;
}

export function SectionHeader({ title, right, style }: { title: string; right?: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <Row justify="space-between" style={[{ marginTop: space.sm }, style]}>
      <T v="overline" tone="muted">
        {title}
      </T>
      {right}
    </Row>
  );
}

/** Small labelled value, for KPI rows. */
export function Stat({ label, value, tone = "primary", sub, style }: { label: string; value: React.ReactNode; tone?: Tone; sub?: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ flex: 1, minWidth: 96, gap: 2 }, style]}>
      <T v="overline" tone="muted">
        {label}
      </T>
      <T v="heading" tone={tone} num>
        {value}
      </T>
      {sub != null && (typeof sub === "string" ? <T v="caption" tone="muted">{sub}</T> : sub)}
    </View>
  );
}

/** Label/value line inside a card. */
export function KV({ label, value, tone = "primary" }: { label: string; value: React.ReactNode; tone?: Tone }) {
  return (
    <Row justify="space-between" style={{ minHeight: 24 }}>
      <T v="caption" tone="muted">
        {label}
      </T>
      {typeof value === "string" || typeof value === "number" ? (
        <T v="caption" tone={tone} num style={{ fontWeight: "600", flexShrink: 1, textAlign: "right" }}>
          {value}
        </T>
      ) : (
        value
      )}
    </Row>
  );
}

// ── Controls ────────────────────────────────────────────────────────────────
type BVariant = "primary" | "secondary" | "danger" | "ghost";
export function Button({
  title,
  onPress,
  variant = "primary",
  icon,
  loading,
  disabled,
  small,
  style,
}: { title: string; onPress?: () => void; variant?: BVariant; icon?: IconName; loading?: boolean; disabled?: boolean; small?: boolean; style?: StyleProp<ViewStyle> }) {
  const { c } = useTheme();
  const bg = variant === "primary" ? c.accent : variant === "danger" ? c.down : variant === "secondary" ? c.surface2 : "transparent";
  const fg = variant === "primary" || variant === "danger" ? c.onAccent : variant === "ghost" ? c.accent : c.text1;
  const off = disabled || loading;
  return (
    <Pressable
      onPress={off ? undefined : onPress}
      hitSlop={small ? 4 : undefined}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      android_ripple={{ color: "rgba(255,255,255,0.15)" }}
      style={({ pressed }) => [
        { minHeight: small ? 36 : TOUCH, paddingHorizontal: small ? space.md : space.lg, borderRadius: radius.md, backgroundColor: bg, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: space.sm, opacity: off ? 0.5 : pressed ? 0.85 : 1 },
        variant === "secondary" && { borderWidth: 1, borderColor: c.border },
        style,
      ]}
    >
      {loading ? <ActivityIndicator size="small" color={fg} /> : icon ? <Feather name={icon} size={16} color={fg} /> : null}
      <Text style={{ color: fg, fontSize: small ? font.sm : font.md, fontWeight: "600" }}>{title}</Text>
    </Pressable>
  );
}

export function IconButton({ icon, onPress, label, tone = "secondary", disabled }: { icon: IconName; onPress?: () => void; label: string; tone?: Tone; disabled?: boolean }) {
  const { c } = useTheme();
  return (
    <Pressable
      onPress={disabled ? undefined : onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      android_ripple={{ color: c.accentSoft, borderless: true, radius: 22 }}
      style={{ width: TOUCH, height: TOUCH, alignItems: "center", justifyContent: "center", opacity: disabled ? 0.4 : 1 }}
    >
      <Feather name={icon} size={20} color={toneColor(c, tone)} />
    </Pressable>
  );
}

export function Chip({ label, selected, onPress, tone }: { label: string; selected?: boolean; onPress?: () => void; tone?: Tone }) {
  const { c } = useTheme();
  const color = tone ? toneColor(c, tone) : selected ? c.accent : c.text2;
  return (
    <Pressable
      onPress={onPress}
      hitSlop={4}
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      style={{ minHeight: 36, paddingHorizontal: space.md, borderRadius: radius.pill, justifyContent: "center", borderWidth: 1, borderColor: selected ? c.accent : c.border, backgroundColor: selected ? c.accentSoft : c.surface }}
    >
      <Text style={{ color, fontSize: font.sm, fontWeight: "600" }}>{label}</Text>
    </Pressable>
  );
}

/** Segmented control. For arm modes pass tones per option. */
export function Segmented<V extends string>({
  options,
  value,
  onChange,
  disabled,
}: { options: { label: string; value: V; tone?: "up" | "down" | "warn" | "accent"; disabled?: boolean }[]; value: V; onChange: (v: V) => void; disabled?: boolean }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: "row", backgroundColor: c.surface2, borderRadius: radius.md, padding: 3, opacity: disabled ? 0.5 : 1 }}>
      {options.map((o) => {
        const on = o.value === value;
        const off = disabled || o.disabled;
        const tint = o.tone ? toneColor(c, o.tone) : c.accent;
        return (
          <Pressable
            key={o.value}
            onPress={off || on ? undefined : () => onChange(o.value)}
            hitSlop={{ top: 4, bottom: 4 }}
            accessibilityRole="button"
            accessibilityState={{ selected: on, disabled: !!o.disabled }}
            style={{ flex: 1, opacity: o.disabled && !on ? 0.4 : 1, minHeight: 36, borderRadius: radius.sm, alignItems: "center", justifyContent: "center", backgroundColor: on ? c.surface : "transparent", borderWidth: on ? 1 : 0, borderColor: on ? tint : "transparent" }}
          >
            <Text style={{ fontSize: font.sm, fontWeight: "700", color: on ? tint : c.text3 }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Badge({ label, tone = "muted" }: { label: string; tone?: Tone }) {
  const { c } = useTheme();
  const color = toneColor(c, tone);
  const bg = tone === "up" ? c.upSoft : tone === "down" ? c.downSoft : tone === "warn" ? c.warnSoft : tone === "accent" ? c.accentSoft : c.surface2;
  return (
    <View style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: radius.pill, backgroundColor: bg, alignSelf: "flex-start" }}>
      <Text style={{ color, fontSize: font.xs, fontWeight: "700" }}>{label}</Text>
    </View>
  );
}

export function Field({ label, hint, error, style, ...input }: TextInputProps & { label: string; hint?: string; error?: string; style?: StyleProp<ViewStyle>; ref?: React.Ref<React.ComponentRef<typeof TextInput>> }) {
  const { c } = useTheme();
  const [focus, setFocus] = useState(false);
  return (
    <View style={[{ gap: 6 }, style]}>
      <T v="label" tone="secondary">
        {label}
      </T>
      <TextInput
        placeholderTextColor={c.text3}
        {...input}
        onFocus={(e) => {
          setFocus(true);
          input.onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocus(false);
          input.onBlur?.(e);
        }}
        style={{ minHeight: TOUCH, borderRadius: radius.md, borderWidth: 1, borderColor: error ? c.down : focus ? c.accent : c.borderStrong, backgroundColor: c.bg, color: c.text1, paddingHorizontal: space.md, fontSize: font.md }}
      />
      {error ? <T v="caption" tone="down">{error}</T> : hint ? <T v="caption" tone="muted">{hint}</T> : null}
    </View>
  );
}

export function SwitchRow({ label, sub, value, onChange, disabled }: { label: string; sub?: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  const { c } = useTheme();
  return (
    <Row justify="space-between" style={{ minHeight: TOUCH }}>
      <View style={{ flex: 1, gap: 2 }}>
        <T>{label}</T>
        {sub ? <T v="caption" tone="muted">{sub}</T> : null}
      </View>
      <Switch value={value} onValueChange={onChange} disabled={disabled} trackColor={{ true: c.accent, false: c.surface2 }} thumbColor={c.onAccent} />
    </Row>
  );
}

export function ListItem({ icon, title, subtitle, right, onPress, chevron = !!onPress }: { icon?: IconName; title: string; subtitle?: string; right?: React.ReactNode; onPress?: () => void; chevron?: boolean }) {
  const { c } = useTheme();
  return (
    <Pressable onPress={onPress} android_ripple={onPress ? { color: c.accentSoft } : undefined} style={{ minHeight: 56, flexDirection: "row", alignItems: "center", gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.sm }}>
      {icon ? (
        <View style={{ width: 36, height: 36, borderRadius: radius.md, backgroundColor: c.accentSoft, alignItems: "center", justifyContent: "center" }}>
          <Feather name={icon} size={18} color={c.accent} />
        </View>
      ) : null}
      <View style={{ flex: 1, gap: 2 }}>
        <T style={{ fontWeight: "600" }}>{title}</T>
        {subtitle ? <T v="caption" tone="muted">{subtitle}</T> : null}
      </View>
      {right}
      {chevron ? <Feather name="chevron-right" size={18} color={c.text3} /> : null}
    </Pressable>
  );
}

/** Date chip that opens the Android date dialog. */
export function DateField({ value, onChange, minimumDate, maximumDate, label }: { value: Date; onChange: (d: Date) => void; minimumDate?: Date; maximumDate?: Date; label?: string }) {
  const { c } = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable onPress={() => setOpen(true)} accessibilityRole="button" style={{ minHeight: 36, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface }}>
        <Feather name="calendar" size={14} color={c.text2} />
        <Text style={{ color: c.text1, fontSize: font.sm, fontWeight: "600" }}>
          {label ?? value.toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric" })}
        </Text>
      </Pressable>
      {open && (
        <DateTimePicker
          value={value}
          mode="date"
          minimumDate={minimumDate}
          maximumDate={maximumDate}
          onChange={(e, d) => {
            setOpen(false);
            if (e.type === "set" && d) onChange(d);
          }}
        />
      )}
    </>
  );
}

// ── Feedback ────────────────────────────────────────────────────────────────
export function Skeleton({ height = 16, width = "100%", style }: { height?: number; width?: ViewStyle["width"]; style?: StyleProp<ViewStyle> }) {
  const { c } = useTheme();
  return <View style={[{ height, width, borderRadius: radius.sm, backgroundColor: c.surface2 }, style]} />;
}

/** Placeholder cards while the first load is in flight. */
export function LoadingCards({ count = 3 }: { count?: number }) {
  return (
    <Col gap={space.md}>
      {Array.from({ length: count }, (_, i) => (
        <Card key={i}>
          <Skeleton width="40%" />
          <Skeleton height={24} width="60%" />
          <Skeleton width="80%" />
        </Card>
      ))}
    </Col>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const { c } = useTheme();
  return (
    <Card style={{ alignItems: "center", paddingVertical: space.xl }}>
      <Feather name="alert-triangle" size={24} color={c.warn} />
      <T style={{ textAlign: "center" }}>{message}</T>
      {onRetry ? <Button title="Retry" variant="secondary" small icon="refresh-cw" onPress={onRetry} /> : null}
    </Card>
  );
}

export function EmptyState({ icon = "inbox", title, message }: { icon?: IconName; title: string; message?: string }) {
  const { c } = useTheme();
  return (
    <View style={{ alignItems: "center", paddingVertical: space.xxl, gap: space.sm }}>
      <Feather name={icon} size={28} color={c.text3} />
      <T v="heading" tone="secondary">
        {title}
      </T>
      {message ? (
        <T v="caption" tone="muted" style={{ textAlign: "center" }}>
          {message}
        </T>
      ) : null}
    </View>
  );
}

// ── Sheets ──────────────────────────────────────────────────────────────────
/** Bottom sheet for forms and dialogs (the web's Dialog). */
export function Sheet({ visible, onClose, title, children, footer }: { visible: boolean; onClose: () => void; title: string; children?: React.ReactNode; footer?: React.ReactNode }) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1, justifyContent: "flex-end" }}>
        <Pressable style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0, backgroundColor: c.backdrop }} onPress={onClose} accessibilityLabel="Close" />
        <View style={{ maxHeight: "90%", backgroundColor: c.surface, borderTopLeftRadius: 16, borderTopRightRadius: 16, paddingBottom: insets.bottom + space.md }}>
          <View style={{ alignItems: "center", paddingTop: space.sm }}>
            <View style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: c.borderStrong }} />
          </View>
          <Row justify="space-between" style={{ paddingHorizontal: space.lg, paddingTop: space.sm }}>
            <T v="heading" style={{ flex: 1 }}>
              {title}
            </T>
            <IconButton icon="x" label="Close" onPress={onClose} />
          </Row>
          <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.lg }} keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
          {footer ? <View style={{ paddingHorizontal: space.lg, gap: space.sm }}>{footer}</View> : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/**
 * Confirmation for money-moving / destructive actions (arm LIVE, master switch, exit, delete, deploy,
 * risk/lot changes). onConfirm may be async; the button shows a spinner and blocks double taps.
 */
export function ConfirmSheet({
  visible,
  onClose,
  title,
  message,
  confirmLabel = "Confirm",
  danger,
  onConfirm,
}: { visible: boolean; onClose: () => void; title: string; message: React.ReactNode; confirmLabel?: string; danger?: boolean; onConfirm: () => unknown | Promise<unknown> }) {
  const [busy, setBusy] = useState(false);
  const run = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await onConfirm();
      onClose();
    } catch (e) {
      // Stay open so the user can retry or cancel; the action did not report success.
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet
      visible={visible}
      onClose={busy ? () => {} : onClose}
      title={title}
      footer={
        <>
          <Button title={confirmLabel} variant={danger ? "danger" : "primary"} loading={busy} onPress={run} />
          <Button title="Cancel" variant="ghost" disabled={busy} onPress={onClose} />
        </>
      }
    >
      {typeof message === "string" ? <T tone="secondary">{message}</T> : message}
    </Sheet>
  );
}

export { Feather };

// Add / edit form from kronos_frontend/app/(main)/accounts/_components/AccountsManager.tsx, as a bottom
// sheet. Same fields, same variables (token sent on edit only when typed), same "Success" check and toasts.
import React, { useState } from "react";
import { Button, Field, Sheet } from "@/components/ui";
import { client } from "@/lib/apollo";
import { errorMessage, toast } from "@/lib/toast";
import { ADD_ACCOUNT, UPDATE_ACCOUNT, type Account } from "@/graphql/accounts";

type Props = {
  /** null = closed; "new" = add; an account = edit it. */
  target: Account | "new" | null;
  onClose: () => void;
  onSaved: () => void;
};

export function AccountFormSheet({ target, onClose, onSaved }: Props) {
  // Remount per target so the form starts from that account's values (the web's handleEdit/resetForm).
  return target ? <Form key={target === "new" ? "new" : target.id} target={target} onClose={onClose} onSaved={onSaved} /> : null;
}

function Form({ target, onClose, onSaved }: { target: Account | "new"; onClose: () => void; onSaved: () => void }) {
  const editing = target !== "new";
  const [label, setLabel] = useState(editing ? target.label : "");
  const [metaAccountId, setMetaAccountId] = useState(editing ? target.metaAccountId : "");
  const [metaApiToken, setMetaApiToken] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    try {
      if (editing) {
        const variables: Record<string, string> = { id: target.id, label, metaAccountId };
        if (metaApiToken) variables.metaApiToken = metaApiToken;
        const res = await client.mutate({ mutation: UPDATE_ACCOUNT, variables, fetchPolicy: "no-cache" });
        const r = res.data?.UpdateAccount?.Response;
        if (r === "Success") {
          toast.success("Account updated");
          onClose();
          onSaved();
        } else toast.error(r ?? "Update failed");
      } else {
        const res = await client.mutate({ mutation: ADD_ACCOUNT, variables: { label, metaAccountId, metaApiToken }, fetchPolicy: "no-cache" });
        const r = res.data?.AddAccount?.Response;
        if (r === "Success") {
          toast.success("Account added");
          onClose();
          onSaved();
        } else toast.error(r ?? "Add failed");
      }
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      visible
      onClose={busy ? () => {} : onClose}
      title={editing ? "Edit account" : "Add account"}
      footer={
        <>
          <Button title={editing ? "Save" : "Add"} loading={busy} onPress={submit} />
          <Button title="Cancel" variant="ghost" disabled={busy} onPress={onClose} />
        </>
      }
    >
      <Field label="Label" placeholder="Label (e.g. Primary Live)" value={label} onChangeText={setLabel} />
      <Field
        label="MetaAPI account ID"
        placeholder="MetaAPI account ID"
        value={metaAccountId}
        onChangeText={setMetaAccountId}
        autoCapitalize="none"
        autoCorrect={false}
      />
      <Field
        label="MetaAPI token"
        placeholder={editing ? "Token (leave blank to keep current)" : "MetaAPI token"}
        hint={editing && target.hasToken ? `Current token ends ••••${target.metaApiTokenLast4}` : undefined}
        value={metaApiToken}
        onChangeText={setMetaApiToken}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
      />
    </Sheet>
  );
}

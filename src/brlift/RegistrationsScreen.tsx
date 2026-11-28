import { Redirect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { canAdminister, isTechnician, type UserRole } from "@/contracts/domain";
import { AppButton } from "@/shared/components/AppButton";
import { FormHeader, FormPanel } from "@/shared/components/FormHeader";
import { Screen } from "@/shared/components/Screen";
import { alert } from "@/shared/components/app-dialog";
import { useAppTheme } from "@/shared/theme/theme";
import { ApiError } from "./api/client";
import { refreshCatalogKind } from "./api/records";
import { Choice, Field } from "./Fields";
import { getSessionScope, sessionIsCurrent, type SessionScope } from "./session-scope";
import { useOperations } from "./state";
import { changeManagedUserActive, listManagedUsers, saveManagedUser, userForm, userRoles, type ManagedUser, type UserForm } from "./user-admin";
import { permitMobileFeature } from "./mobile-update-state";

const panelActions = { flexDirection: "row", flexWrap: "wrap", gap: 10 } as const;
const roleOptions = Object.entries(userRoles).map(([value, label]) => ({ value, label }));

export function RegistrationsScreen() {
  const user = useOperations((state) => state.user);
  const hydrated = useOperations((state) => state.hydrated);
  const databaseId = useOperations((state) => state.databaseId);
  if (!hydrated) return <Screen><ActivityIndicator accessibilityLabel="Carregando" /></Screen>;
  if (!user?.id || !canAdminister(user.role)) return <Redirect href="/" />;
  return <UserDirectory key={JSON.stringify([databaseId, user.id])} actorId={user.id} />;
}

function UserDirectory({ actorId }: { actorId: string }) {
  const theme = useAppTheme();
  const [users, setUsers] = useState<ManagedUser[] | null>(null);
  const [query, setQuery] = useState("");
  const [editor, setEditor] = useState<{ original?: ManagedUser; form: UserForm } | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const pending = useRef(false);

  const run = useCallback(async (operation: (scope: SessionScope) => Promise<void>, scope = getSessionScope()) => {
    if (pending.current || !sessionIsCurrent(scope) || !permitMobileFeature("registrations")) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      await operation(scope);
    } catch (cause) {
      if (sessionIsCurrent(scope)) {
        if (cause instanceof ApiError && cause.status === 403) {
          setUsers(null);
          setEditor(null);
        }
        setError(cause instanceof Error ? cause.message : "Não foi possível concluir. Tente novamente.");
      }
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }, []);

  const load = useCallback(async (scope: SessionScope) => {
    const list = await listManagedUsers();
    if (sessionIsCurrent(scope)) setUsers(list);
  }, []);

  useEffect(() => {
    void run(load);
  }, [run, load]);

  async function afterChange(scope: SessionScope, message: string) {
    if (!sessionIsCurrent(scope)) return;
    setNotice(message);
    // The mutation is already confirmed. A refresh failure must not look like
    // a failed create/activation and invite another submission.
    const technicianRefresh = refreshCatalogKind("technicians", scope).catch(() => {
      if (sessionIsCurrent(scope)) setNotice(message + " Use Atualizar do servidor para atualizar os seletores.");
    });
    try {
      if (canAdminister(useOperations.getState().user?.role)) await load(scope);
    } finally {
      await technicianRefresh;
    }
  }

  function open(user?: ManagedUser) {
    setError("");
    setNotice("");
    setEditor({ original: user, form: userForm(user) });
  }

  function update(patch: Partial<UserForm>) {
    setEditor((current) => current && { ...current, form: { ...current.form, ...patch } });
  }

  function save() {
    if (!editor) return;
    void run(async (scope) => {
      const { user } = await saveManagedUser(editor.form, editor.original);
      if (!sessionIsCurrent(scope)) return;
      setEditor(null);
      if (user.id === actorId) {
        const state = useOperations.getState();
        state.setUser({ ...state.user, ...user });
      }
      await afterChange(scope, editor.original ? "Usuário atualizado." : "Usuário criado.");
    });
  }

  function changeAccess(user: ManagedUser) {
    const scope = getSessionScope();
    const active = !user.active;
    const label = active ? "Reativar" : "Desativar";
    alert(`${label} ${user.name}?`,
      active ? "O acesso do usuário será liberado novamente." : "O acesso será bloqueado. O cadastro e o histórico serão preservados.",
      [{ text: "Cancelar", style: "cancel" }, { text: label, style: active ? "default" : "destructive", onPress: () => {
        void run(async (reviewedScope) => {
          await changeManagedUserActive(user, active);
          await afterChange(reviewedScope, active ? "Usuário reativado." : "Usuário desativado. O histórico foi preservado.");
        }, scope);
      } }],
    );
  }

  const errorMessage = !!error && <Text accessibilityRole="alert" style={{ color: theme.danger }}>{error}</Text>;
  if (editor) {
    const { original, form } = editor;
    return <Screen key="editor" keyboardAware>
      <FormPanel title={original ? "Editar usuário" : "Adicionar usuário"}
        hint={original ? "A senha em branco não será alterada." : "Use Técnico + ADM para dar acesso administrativo e manter o cadastro técnico."}>
        <View style={{ gap: 10 }} pointerEvents={busy ? "none" : "auto"}>
          <Field label="Nome completo" value={form.name} onChange={(name) => update({ name: name.toUpperCase() })} />
          <Choice label="Perfil de acesso" value={form.role} options={roleOptions} onChange={(role) => update({ role: role as UserRole })} />
          {isTechnician(form.role) && <Field label="CPF" digitsOnly value={form.cpf} onChange={(cpf) => update({ cpf: cpf.replace(/\D/g, "").slice(0, 11) })} />}
          <Field label="E-mail de acesso" value={form.email} onChange={(email) => update({ email })} />
          <Field label={original ? "Nova senha (opcional)" : "Senha inicial"} secure value={form.password} onChange={(password) => update({ password })} />
        </View>
        {errorMessage}
        <AppButton loading={busy} onPress={save}>Salvar usuário</AppButton>
        <AppButton disabled={busy} variant="secondary" onPress={() => { setEditor(null); setError(""); }}>Cancelar</AppButton>
      </FormPanel>
    </Screen>;
  }

  const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
  const term = normalize(query);
  const filtered = users?.filter((user) => normalize(`${user.name} ${user.email || ""} ${userRoles[user.role]}`).includes(term)) || [];
  return <Screen key="directory" keyboardAware>
    <FormHeader eyebrow="Administração" title="Usuários cadastrados" description="Gerencie o acesso ao sistema e os cadastros técnicos vinculados. Esta área precisa de conexão." />
    {!!notice && <Text accessibilityLiveRegion="polite" style={{ color: theme.success }}>{notice}</Text>}
    {errorMessage}
    {users === null ? busy ? <ActivityIndicator color={theme.brandText} accessibilityLabel="Carregando usuários" />
      : <AppButton variant="secondary" onPress={() => void run(load)}>Tentar novamente</AppButton>
      : <>
        <AppButton disabled={busy} onPress={() => open()}>+ Adicionar usuário</AppButton>
        <Field label="Buscar nome, e-mail ou perfil" value={query} onChange={setQuery} />
        {error && <AppButton disabled={busy} variant="secondary" onPress={() => void run(load)}>Atualizar lista</AppButton>}
        {!filtered.length && <Text style={{ color: theme.textMuted }}>{term ? "Nenhum usuário encontrado." : "Nenhum usuário cadastrado."}</Text>}
        {filtered.map((user) => <FormPanel key={user.id} title={user.name + (user.id === actorId ? " · Você" : "")}>
          <Text style={{ color: theme.textMuted }}>{user.email || "Sem acesso ao sistema"}</Text>
          <Text style={{ color: theme.text, fontSize: 13 }}>{userRoles[user.role]} · {user.active ? "Ativo" : "Desativado"}</Text>
          {!!user.technician && <Text style={{ color: theme.textMuted, fontSize: 12 }}>Cadastro técnico vinculado</Text>}
          <View style={panelActions}>
            <AppButton variant="secondary" disabled={busy} onPress={() => open(user)}>Editar</AppButton>
            {user.id !== actorId && <AppButton disabled={busy} variant="ghost" onPress={() => changeAccess(user)}>{user.active ? "Desativar" : "Reativar"}</AppButton>}
          </View>
        </FormPanel>)}
      </>}
  </Screen>;
}

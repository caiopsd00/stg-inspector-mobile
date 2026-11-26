import { useEffect, useState } from "react";
import { alert } from "@/shared/components/app-dialog";
import { Text, View } from "react-native";
import { AppButton } from "@/shared/components/AppButton";
import { Screen } from "@/shared/components/Screen";
import { useAppTheme } from "@/shared/theme/theme";
import { Field, Title } from "./Fields";
import { request, refresh } from "./api";
import { useOperations } from "./state";
import { isTechnician, type UserRole } from "@/contracts/domain";

type Profile = { id: string; name: string; email: string; cpf: string; role: UserRole };

export function ProfileScreen({ onClose }: { onClose: () => void }) {
  const theme = useAppTheme();
  const setUser = useOperations((state) => state.setUser);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [currentPassword, setCurrentPassword] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    request<{ user: Profile }>("/profile")
      .then((result) => { if (active) setProfile(result.user); })
      .catch((reason) => { if (active) setError((reason as Error).message); });
    return () => { active = false; };
  }, []);

  async function save() {
    if (!profile) return;
    const cpf = profile.cpf.replace(/\D/g, "");
    if (!profile.name.trim() || !/^\S+@\S+\.\S+$/.test(profile.email) || (isTechnician(profile.role) && cpf.length !== 11) || !currentPassword) {
      setError("Informe nome, e-mail válido, CPF de 11 dígitos e senha atual.");
      return;
    }
    if (password && password.length < 10) {
      setError("A nova senha precisa ter pelo menos 10 caracteres.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const result = await request<{ user: Profile }>("/profile", {
        name: profile.name.trim(), email: profile.email.trim(), cpf,
        currentPassword, ...(password ? { password } : {}),
      }, "PUT");
      setUser(result.user);
      setCurrentPassword("");
      setPassword("");
      try {
        await refresh();
        alert("Perfil atualizado", "Seu cadastro técnico foi atualizado junto com seu usuário.");
      } catch {
        alert("Perfil atualizado", "O perfil foi salvo. Atualize os dados do servidor quando a conexão voltar.");
      }
      onClose();
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return <Screen keyboardAware>
    <Title>Editar meu perfil</Title>
    <Text style={{ color: theme.textMuted }}>Nome, e-mail, CPF e senha. A função de acesso não pode ser alterada aqui. Esta ação exige internet.</Text>
    {profile ? <View style={{ gap: 8 }}>
      <Field label="Nome" value={profile.name} onChange={(name) => setProfile({ ...profile, name })} />
      <Field label="E-mail" value={profile.email} onChange={(email) => setProfile({ ...profile, email })} />
      {isTechnician(profile.role) && <Field label="CPF" digitsOnly value={profile.cpf} onChange={(cpf) => setProfile({ ...profile, cpf })} />}
      <Field label="Senha atual (obrigatória)" secure value={currentPassword} onChange={setCurrentPassword} />
      <Field label="Nova senha (opcional)" secure value={password} onChange={setPassword} />
      {!!error && <Text accessibilityRole="alert" style={{ color: theme.danger }}>{error}</Text>}
      <AppButton loading={busy} onPress={save}>Salvar perfil</AppButton>
    </View> : <Text style={{ color: error ? theme.danger : theme.textMuted }}>{error || "Carregando perfil..."}</Text>}
    <AppButton variant="secondary" onPress={onClose}>Voltar</AppButton>
  </Screen>;
}

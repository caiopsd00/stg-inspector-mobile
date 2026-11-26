import { canAdminister, isTechnician, type UserRole } from "@/contracts/domain";
import { request } from "./api/client";
import { useOperations } from "./state";

export type ManagedUser = {
  id: string;
  name: string;
  email: string | null;
  role: UserRole;
  active: boolean;
  cpf?: string;
  hasAccess?: boolean;
  technician: { id: string; cpf: string; active: boolean } | null;
};

export type UserForm = { name: string; cpf: string; email: string; password: string; role: UserRole };
export const userRoles = {
  technician: "Técnico",
  admin: "Administrador",
  technician_admin: "Técnico + ADM",
} satisfies Record<UserRole, string>;

export function userForm(user?: ManagedUser): UserForm {
  return { name: user?.name || "", cpf: user?.technician?.cpf || user?.cpf || "", email: user?.email || "", password: "", role: user?.role || "technician" };
}

export function userRequestBody(form: UserForm, editing?: ManagedUser) {
  const name = form.name.trim();
  const email = form.email.trim().toLowerCase();
  const cpf = isTechnician(form.role) ? form.cpf.replace(/\D/g, "") : "";
  if (!name || name.length > 300) throw Error("Informe um nome com até 300 caracteres.");
  if (isTechnician(form.role) && cpf.length !== 11) throw Error("Informe o CPF do técnico (11 dígitos).");
  if ((!editing || canAdminister(form.role) || editing.email || editing.hasAccess) && !email)
    throw Error("Informe o e-mail de acesso.");
  if (email && (!/^\S+@\S+\.\S+$/.test(email) || email.length > 254)) throw Error("Informe um e-mail válido.");
  if ((!editing || (email && (editing.hasAccess === false || !editing.email))) && !form.password)
    throw Error("Informe a senha inicial para liberar o acesso.");
  if (form.password && !email) throw Error("Informe o e-mail para definir uma senha de acesso.");
  if (form.password && (form.password.length < 10 || form.password.length > 1024))
    throw Error("A senha precisa ter entre 10 e 1024 caracteres.");
  return { name, email, cpf, role: form.role, ...(form.password ? { password: form.password } : {}) };
}

function requireAdmin() {
  const user = useOperations.getState().user;
  if (!user?.id || !canAdminister(user.role))
    throw Error("Somente administradores podem gerenciar usuários.");
  return user.id;
}

export async function listManagedUsers() {
  requireAdmin();
  return (await request<{ users: ManagedUser[] }>("/users")).users;
}

export async function saveManagedUser(form: UserForm, editing?: ManagedUser) {
  requireAdmin();
  const body = userRequestBody(form, editing);
  return request<{ user: Pick<ManagedUser, "id" | "name" | "role" | "active"> & { email: string } }>(
    editing ? "/users/" + encodeURIComponent(editing.id) : "/users",
    body,
    editing ? "PUT" : "POST",
  );
}

export async function changeManagedUserActive(user: ManagedUser, active: boolean) {
  const actor = requireAdmin();
  if (!active && actor === user.id) throw Error("Não é possível desativar sua própria conta.");
  await request("/users/" + encodeURIComponent(user.id) + "/active", { active }, "PUT");
}

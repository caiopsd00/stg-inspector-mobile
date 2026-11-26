import { beforeEach, describe, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({
  request: vi.fn(),
  user: { id: "admin-1", role: "admin" } as { id: string; role: string } | null,
}));
vi.mock("../src/brlift/api/client", () => ({ request: mock.request }));
vi.mock("../src/brlift/state", () => ({ useOperations: { getState: () => ({ user: mock.user }) } }));

import { changeManagedUserActive, listManagedUsers, saveManagedUser, userForm, userRequestBody, type ManagedUser } from "../src/brlift/user-admin";

const user: ManagedUser = {
  id: "other", name: "Pessoa Teste", email: "teste@example.test", role: "technician", active: true, hasAccess: true,
  technician: { id: "tech-1", cpf: "01234567890", active: true },
};
const blank = userForm();

beforeEach(() => {
  vi.clearAllMocks();
  mock.user = { id: "admin-1", role: "admin" };
  mock.request.mockResolvedValue({ users: [user], user });
});

describe("Cadastros mobile", () => {
  it.each(["admin", "technician_admin"])("permite consultar e cadastrar para %s", async (role) => {
    mock.user = { id: "admin-1", role };
    await expect(listManagedUsers()).resolves.toEqual([user]);
    await saveManagedUser({ ...blank, role: "admin", name: "Novo ADM", email: "novo@example.test", password: "senha de teste" });
    expect(mock.request).toHaveBeenNthCalledWith(1, "/users");
    expect(mock.request).toHaveBeenNthCalledWith(2, "/users", expect.objectContaining({ role: "admin", cpf: "" }), "POST");
  });

  it("não envia operações administrativas quando a conta é de técnico", async () => {
    mock.user = { id: "tech-1", role: "technician" };
    await expect(listManagedUsers()).rejects.toThrow("Somente administradores");
    await expect(changeManagedUserActive(user, false)).rejects.toThrow("Somente administradores");
    await expect(saveManagedUser(blank)).rejects.toThrow("Somente administradores");
    expect(mock.request).not.toHaveBeenCalled();
  });

  it("mantém CPF técnico e não envia uma senha vazia na edição", async () => {
    await saveManagedUser({ ...userForm(user), role: "technician_admin" }, user);
    expect(mock.request).toHaveBeenCalledWith("/users/other", {
      name: user.name, email: user.email, cpf: user.technician?.cpf, role: "technician_admin",
    }, "PUT");
  });

  it("exige CPF para perfil técnico e senha ao liberar acesso a cadastro básico", () => {
    expect(() => userRequestBody({ ...userForm(user), cpf: "" }, user)).toThrow("CPF");
    const basic = { ...user, email: "", hasAccess: false };
    expect(() => userRequestBody({ ...userForm(basic), email: "novo@example.test" }, basic)).toThrow("senha inicial");
    expect(userRequestBody(userForm(basic), basic)).toMatchObject({ email: "", role: "technician" });
  });

  it("altera somente o acesso e não permite desativar a própria conta", async () => {
    await expect(changeManagedUserActive({ ...user, id: "admin-1" }, false)).rejects.toThrow("própria conta");
    expect(mock.request).not.toHaveBeenCalled();
    await changeManagedUserActive(user, false);
    expect(mock.request).toHaveBeenCalledWith("/users/other/active", { active: false }, "PUT");
  });
});

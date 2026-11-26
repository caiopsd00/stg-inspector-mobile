import * as SecureStore from "expo-secure-store";

import { useOperations, type SessionUser } from "../state";
import { acceptDatabase } from "../workspace";
import { request, SESSION_TOKEN_KEY } from "./client";

type LoginResponse = {
  databaseId: string;
  contractVersion: number;
  token: string;
  user: SessionUser;
};

export async function login(
  email: string,
  password: string,
  archive = false,
) {
  const result = await request<LoginResponse>("/auth/login", {
    email,
    password,
  });
  await acceptDatabase(result.databaseId, result.contractVersion, archive);
  await SecureStore.setItemAsync(SESSION_TOKEN_KEY, result.token);
  useOperations.getState().setUser(result.user);
}

export async function logout() {
  try {
    await request("/auth/logout", {});
  } finally {
    await SecureStore.deleteItemAsync(SESSION_TOKEN_KEY);
    useOperations.getState().setUser(null);
  }
}

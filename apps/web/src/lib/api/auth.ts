import { authApi } from "./client";

export type UserType = "user" | "company";
export type UserRole = "owner" | "manager" | "staff" | "customer";
export type OtpPurpose = "register" | "login";

export interface AuthUser {
  id: string;
  email: string;
  userType: UserType;
  companyId: string | null;
}

export interface MeResponse extends AuthUser {
  name: string | null;
  phone: string | null;
  role: UserRole;
  emailVerified: boolean;
  company:
    | {
        id: string;
        name: string;
        slug: string;
        phone: string | null;
        addresses: Array<{
          id: string;
          name: string;
          latitude: number;
          longitude: number;
        }>;
      }
    | null;
  createdAt: string;
}

export interface OtpSentResponse {
  ok: true;
  message: string;
  email: string;
}

export interface AuthTokenResponse {
  ok: true;
  token: string;
  user: AuthUser;
}

export const authEndpoints = {
  register: (email: string, userType: UserType) =>
    authApi.post<OtpSentResponse>("/register", { email, userType }).then((r) => r.data),

  verifyRegister: (email: string, code: string) =>
    authApi.post<AuthTokenResponse>("/verify-register", { email, code }).then((r) => r.data),

  login: (email: string) =>
    authApi.post<OtpSentResponse>("/login", { email }).then((r) => r.data),

  verifyLogin: (email: string, code: string) =>
    authApi.post<AuthTokenResponse>("/verify-login", { email, code }).then((r) => r.data),

  resend: (email: string, purpose: OtpPurpose) =>
    authApi.post<OtpSentResponse>("/resend-otp", { email, purpose }).then((r) => r.data),

  me: () => authApi.get<MeResponse>("/me").then((r) => r.data),

  updateContact: (data: { name?: string; phone?: string }) =>
    authApi.patch<MeResponse>("/me/contact", data).then((r) => r.data),

  createCompany: (data: {
    name: string;
    phone: string;
    address: { name: string; latitude: number; longitude: number };
  }) =>
    authApi
      .post<{ ok: true; token: string; company: MeResponse["company"] }>(
        "/me/company",
        data,
      )
      .then((r) => r.data),

  addCompanyAddress: (data: { name: string; latitude: number; longitude: number }) =>
    authApi.post("/me/company/addresses", data).then((r) => r.data),
};

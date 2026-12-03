export type UserRole = "staff" | "parent" | "admin";

export type AuthProfile = {
  id: string;
  fullName: string;
  role: UserRole;
  daycareId: string | null;
  daycareName: string | null;
  timezone: string;
};

export type LoginState = { error: string | null };

export type Invitation = {
  code: string; // "7K4P9"
  email: string; // "lucia.fernandez@gmail.com"
  password: string; // "contraseña"
  kidName: string; // "Mateo"
  roomLabel: string; // "Sala Soles"
  initial: string; // "M"
  avatarBg: string; // "#A9D9E8"
  avatarText: string; // "#1F7A93"
  consentText: string;
};

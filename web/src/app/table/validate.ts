// Step validation for the Operating Table. The copy for steps 1 and 2 is requirement 2.2 and 2.3 word for word.
export interface FormValues {
  secret: string;
  heirName: string;
  heirEmail: string;
  signedIn: boolean;
}

export type FieldId = "secret" | "heirName" | "heirEmail" | "signin";
export interface FormError {
  field: FieldId;
  message: string;
}

export const COPY = {
  emptySecret: "Give the creature something to guard.",
  noHeirName: "Name your heir.",
  noEmail:
    "We need your heir's email. It's where their invitation goes, and the only account the last piece is released to.",
  badEmail: "That email looks cursed. Check the spelling.",
  notSignedIn: "Sign in first, so your check-ins are signed by you and nobody else.",
} as const;

export function validateStep(step: number, v: FormValues): FormError | null {
  if (step === 1 && !v.secret.trim()) return { field: "secret", message: COPY.emptySecret };
  if (step === 2) {
    if (!v.heirName.trim()) return { field: "heirName", message: COPY.noHeirName };
    const email = v.heirEmail.trim();
    if (!email) return { field: "heirEmail", message: COPY.noEmail };
    if (!/^\S+@\S+\.\S+$/.test(email)) return { field: "heirEmail", message: COPY.badEmail };
  }
  if (step === 3 && !v.signedIn) return { field: "signin", message: COPY.notSignedIn };
  return null;
}

/** Simulated Google sign-in. No real account is used; the address is random. */
export function fakeOwner(): { account: string; address: string } {
  const bytes = new Uint8Array(32);
  globalThis.crypto.getRandomValues(bytes);
  const address = "0x" + [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  return { account: "owner@example.com", address };
}
export const shortAddr = (a: string): string => `${a.slice(0, 6)}…${a.slice(-4)}`;

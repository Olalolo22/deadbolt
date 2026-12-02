// What people leave behind: the chips on step 1 and their sample text (from docs/prototype/app.js, KINDS).
export type Kind = "letter" | "keys" | "access" | "instructions";

const WORDS = "ghost lantern velvet orbit marble thunder candle meadow riddle anchor willow spark";

export const KIND_ORDER: readonly Kind[] = ["letter", "keys", "access", "instructions"];

export const KINDS: Record<Kind, { chip: string; label: string; placeholder: string; sample: string }> = {
  letter: {
    chip: "A letter",
    label: "Use a sample letter",
    placeholder: "Dear…",
    sample: `Dear Aisha,

If you're reading this, the raven was right and I'm gone. Don't panic. Here's everything you need:

1. The wallet words: ${WORDS}
2. The land documents are in the blue file, top shelf of my wardrobe.
3. Uncle Tunde still owes me ₦200,000. Collect it with a smile.

I'm proud of you. I always have been.

Love, Dad`,
  },
  keys: {
    chip: "Keys",
    label: "Use sample wallet words",
    placeholder: "Seed phrase, hardware wallet PIN…",
    sample: `Wallet recovery words:\n${WORDS}\n\nHardware wallet PIN: 4471 (it's in the drawer under the TV).`,
  },
  access: {
    chip: "Passwords",
    label: "Use sample passwords",
    placeholder: "Email, bank app, phone passcode…",
    sample: "Email: dad.bello@example.com\nPassword: Lagos-Rain-1987\n\nBank app PIN: 2580\nPhone passcode: 091919",
  },
  instructions: {
    chip: "Instructions",
    label: "Use sample instructions",
    placeholder: "Where the documents are, who to call…",
    sample:
      "The will is with Barrister Okafor in Marina.\nLand documents: blue file, top shelf of my wardrobe.\nLife insurance: the policy is in the same file. Call the number on the front.",
  },
};

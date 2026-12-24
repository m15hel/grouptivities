// The Squish toys' names and reactions. Kept apart from the 3D models so the
// main app can show the toy picker without loading three.js.

export type ToyId = "glowy" | "puppy" | "seal" | "otter";

export interface ToyInfo {
  label: string;
  reactions: string[];
}

export const TOYS: Record<ToyId, ToyInfo> = {
  glowy: { label: "Glowy", reactions: ["hehe", "boing!", "eep", "squish", "!!", "hi :)", "teehee", "mrrp"] },
  puppy: { label: "Puppy", reactions: ["woof!", "arf", "bork", "*wags*", "awoo", "ruff!", "pant pant"] },
  seal: { label: "Seal", reactions: ["ork ork!", "arf arf", "*flap flap*", "blub", "honk", "*wiggles*", "splash!"] },
  otter: { label: "Otter", reactions: ["*squeak*", "chirp!", "otterly squished!", "*nom nom fish*", "hehe", "*splash*", "eep!"] },
};

export const TOY_IDS = Object.keys(TOYS) as ToyId[];

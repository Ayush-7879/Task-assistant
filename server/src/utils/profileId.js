import crypto from "crypto";

// "USR-" plus 6 characters. The alphabet leaves out 0, O, 1 and I, which are easy to misread.
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const PROFILE_ID_RE = /^USR-[A-HJ-NP-Z2-9]{6}$/;

export const newProfileId = () =>
  "USR-" + Array.from({ length: 6 }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join("");

// What a person types: any case, spaces around it, and the "USR-" part may be left off.
export function normalizeProfileId(input) {
  const v = String(input ?? "").trim().toUpperCase();
  return /^[A-HJ-NP-Z2-9]{6}$/.test(v) ? `USR-${v}` : v;
}

// An ID that no user has yet. The unique index on the User model is the final guard against a race.
export async function generateUniqueProfileId(User) {
  for (let i = 0; i < 12; i++) {
    const id = newProfileId();
    if (!(await User.exists({ profileId: id }))) return id;
  }
  throw new Error("Could not create a unique profile ID");
}

// Gives a user without an ID one (older accounts). Safe to call every time.
export async function ensureProfileId(User, user) {
  if (user.profileId) return user;
  for (let i = 0; i < 5; i++) {
    const profileId = await generateUniqueProfileId(User);
    try {
      const res = await User.updateOne({ _id: user._id, profileId: null }, { $set: { profileId } }, { overwriteImmutable: true });
      if (res.modifiedCount === 0) {
        // someone else (another request) gave it one first
        const fresh = await User.findById(user._id).select("profileId");
        user.profileId = fresh?.profileId;
      } else {
        user.profileId = profileId;
      }
      return user;
    } catch (err) {
      if (err.code !== 11000) throw err; // lost a race for that exact ID: try another
    }
  }
  throw new Error("Could not create a unique profile ID");
}

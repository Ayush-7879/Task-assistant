import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { z } from "zod";
import User from "../models/User.js";
import { isValidTimeZone } from "../utils/time.js";
import { generateUniqueProfileId, ensureProfileId } from "../utils/profileId.js";
import AccountFeedback, { LEAVE_REASONS } from "../models/AccountFeedback.js";
import { deleteAccount, clearPersonalTasks, clearProjects } from "../services/accountService.js";
import Task from "../models/Task.js";
import Team from "../models/Team.js";

const registerSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(100),
  email: z.string().trim().toLowerCase().email("Enter a valid email"),
  password: z.string().min(8, "Password must be at least 8 characters").max(72),
  timezone: z.string().max(64).optional(),
});

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1).max(72),
});

const badRequest = (res, error) =>
  res.status(400).json({
    error: {
      code: "VALIDATION_ERROR",
      message: error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; "),
    },
  });

const signToken = (userId) =>
  jwt.sign({ sub: String(userId) }, process.env.JWT_SECRET, { expiresIn: "7d" });

const publicUser = (u) => ({ id: u._id, profileId: u.profileId || null, name: u.name, email: u.email, timezone: u.timezone, avatar: u.avatar || null, address: u.address || null, pincode: u.pincode || null, createdAt: u.createdAt });

// Used to keep login timing similar when the email does not exist.
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", 10);

export async function register(req, res) {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed.error);
  const { name, email, password, timezone } = parsed.data;

  if (await User.exists({ email })) {
    return res.status(409).json({ error: { code: "EMAIL_TAKEN", message: "Email already registered" } });
  }

  const passwordHash = await bcrypt.hash(password, 12);
  let user;
  for (let attempt = 0; ; attempt++) {
    try {
      user = await User.create({ name, email, passwordHash, profileId: await generateUniqueProfileId(User), ...(timezone && { timezone }) });
      break;
    } catch (err) {
      const sameId = err.code === 11000 && err.keyPattern?.profileId;
      if (!sameId || attempt >= 4) throw err;
    }
  }
  res.status(201).json({ token: signToken(user._id), user: publicUser(user) });
}

export async function login(req, res) {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed.error);
  const { email, password } = parsed.data;

  const user = await User.findOne({ email }).select("+passwordHash");
  // Users without a passwordHash (e.g. created by another app in a shared database) cannot log in here.
  const hash = user?.passwordHash || DUMMY_HASH;
  const ok = await bcrypt.compare(password, hash);
  if (!user?.passwordHash || !ok) {
    return res.status(401).json({ error: { code: "BAD_CREDENTIALS", message: "Invalid email or password" } });
  }
  await ensureProfileId(User, user);
  res.json({ token: signToken(user._id), user: publicUser(user) });
}

export async function me(req, res) {
  const user = await User.findById(req.user.id);
  if (!user) {
    return res.status(401).json({ error: { code: "UNAUTHORIZED", message: "Account not found" } });
  }
  await ensureProfileId(User, user);
  res.json({ user: publicUser(user) });
}

// ---- Profile ---------------------------------------------------------------------------------

const profileSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(100),
  timezone: z.string().max(64).refine(isValidTimeZone, "Choose a valid time zone"),
  email: z.string().trim().toLowerCase().email("Enter a valid email").optional(),
  currentPassword: z.string().max(72).optional(), // needed only when the email changes
  // Optional postal address. An empty string clears the field.
  address: z.string().trim().max(250, "Address is too long (250 characters at most)").nullable().optional(),
  pincode: z
    .string()
    .trim()
    .regex(/^(\d{6})?$/, "Pincode must be 6 digits")
    .nullable()
    .optional(),
  // Display picture: a small image as a data URL, or null to remove it. undefined leaves it as it is.
  avatar: z
    .string()
    .max(90000, "That picture is too large")
    .regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/, "Choose a JPG, PNG or WebP picture")
    .nullable()
    .optional(),
});

// Name, time zone, picture, address, pincode and email. The email is the login, so changing it asks for the current password.
export async function updateProfile(req, res) {
  const parsed = profileSchema.safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed.error);
  const { name, timezone, email, currentPassword, avatar, address, pincode } = parsed.data;

  const user = await User.findById(req.user.id).select("+passwordHash");
  if (!user) return res.status(401).json({ error: { code: "UNAUTHORIZED", message: "Account not found" } });

  const changes = { name, timezone };
  if (avatar !== undefined) changes.avatar = avatar;
  if (address !== undefined) changes.address = address || null;
  if (pincode !== undefined) changes.pincode = pincode || null;
  if (email && email !== user.email) {
    if (!currentPassword) {
      return res.status(400).json({ error: { code: "PASSWORD_REQUIRED", message: "Enter your current password to change your email" } });
    }
    if (!user.passwordHash || !(await bcrypt.compare(currentPassword, user.passwordHash))) {
      return res.status(400).json({ error: { code: "BAD_CREDENTIALS", message: "Current password is not correct" } });
    }
    if (await User.exists({ email, _id: { $ne: user._id } })) {
      return res.status(409).json({ error: { code: "EMAIL_TAKEN", message: "Email already registered" } });
    }
    changes.email = email;
  }

  user.set(changes);
  await user.save();
  res.json({ user: publicUser(user) });
}

const passwordSchema = z.object({
  currentPassword: z.string().min(1, "Enter your current password").max(72),
  newPassword: z.string().min(8, "New password must be at least 8 characters").max(72),
});

export async function changePassword(req, res) {
  const parsed = passwordSchema.safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed.error);
  const { currentPassword, newPassword } = parsed.data;

  const user = await User.findById(req.user.id).select("+passwordHash");
  if (!user) return res.status(401).json({ error: { code: "UNAUTHORIZED", message: "Account not found" } });
  if (!user.passwordHash || !(await bcrypt.compare(currentPassword, user.passwordHash))) {
    return res.status(400).json({ error: { code: "BAD_CREDENTIALS", message: "Current password is not correct" } });
  }
  if (currentPassword === newPassword) {
    return res.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Choose a password different from the current one" } });
  }
  user.passwordHash = await bcrypt.hash(newPassword, 12);
  await user.save();
  res.json({ ok: true });
}

const deleteSchema = z.object({
  reason: z.enum(LEAVE_REASONS, { errorMap: () => ({ message: "Tell us why you are leaving" }) }),
  comment: z.string().trim().max(1000, "The feedback can be up to 1000 characters").optional(),
  password: z.string().min(1, "Enter your password").max(72),
  confirm: z.literal("DELETE", { errorMap: () => ({ message: "Type DELETE to confirm" }) }),
});

// POST /api/auth/delete-account { reason, comment?, password, confirm: "DELETE" }
// The feedback is saved first, then the account and its data are deleted for good. This cannot be undone.
export async function removeAccount(req, res) {
  const parsed = deleteSchema.safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed.error);
  const { reason, comment, password } = parsed.data;

  const user = await User.findById(req.user.id).select("+passwordHash");
  if (!user) return res.status(401).json({ error: { code: "UNAUTHORIZED", message: "Account not found" } });
  if (!user.passwordHash || !(await bcrypt.compare(password, user.passwordHash))) {
    return res.status(400).json({ error: { code: "BAD_CREDENTIALS", message: "Password is not correct" } });
  }

  const daysUsed = Math.max(0, Math.floor((Date.now() - new Date(user.createdAt).getTime()) / 86400000));
  await AccountFeedback.create({ reason, comment: comment || "", daysUsed });
  await deleteAccount(user._id);
  res.json({ ok: true });
}

// GET /api/auth/my-data - how much there is to clear, so the screen can say it before asking
export async function myDataCounts(req, res) {
  const [tasks, projects] = await Promise.all([
    Task.countDocuments({ user: req.user.id, team: null }),
    Team.countDocuments({ "members.user": req.user.id }),
  ]);
  res.json({ tasks, projects });
}

const clearSchema = z
  .object({ tasks: z.boolean().default(false), projects: z.boolean().default(false), confirm: z.literal("DELETE", { errorMap: () => ({ message: "Type DELETE to confirm" }) }) })
  .refine((v) => v.tasks || v.projects, "Choose what to delete");

// POST /api/auth/clear-data { tasks, projects, confirm: "DELETE" } - deletes the chosen data but keeps the account
export async function clearData(req, res) {
  const parsed = clearSchema.safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed.error);
  const out = { tasks: 0, projects: 0 };
  if (parsed.data.tasks) out.tasks = await clearPersonalTasks(req.user.id);
  if (parsed.data.projects) {
    const r = await clearProjects(req.user.id);
    out.projects = r.projects;
  }
  res.json({ ok: true, deleted: out });
}

import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { z } from "zod";
import User from "../models/User.js";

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

const publicUser = (u) => ({ id: u._id, name: u.name, email: u.email, timezone: u.timezone });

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
  const user = await User.create({ name, email, passwordHash, ...(timezone && { timezone }) });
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
  res.json({ token: signToken(user._id), user: publicUser(user) });
}

export async function me(req, res) {
  const user = await User.findById(req.user.id);
  if (!user) {
    return res.status(401).json({ error: { code: "UNAUTHORIZED", message: "Account not found" } });
  }
  res.json({ user: publicUser(user) });
}

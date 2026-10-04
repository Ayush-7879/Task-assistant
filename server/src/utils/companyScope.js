import Team from "../models/Team.js";

// The Main profile (req.company === null) sees everything. A company sees only what belongs to it.

// Tasks: a personal task belongs to the company it was made in. A task of a project belongs to the company in
// which this person sees that project.
export async function taskScope(req) {
  if (!req.company) return {};
  const teams = await Team.find({ members: { $elemMatch: { user: req.user.id, company: req.company } } })
    .select("_id")
    .lean();
  return { $or: [{ team: null, company: req.company }, { team: { $in: teams.map((t) => t._id) } }] };
}

// Joins a normal filter with a scope from taskScope(). Safe even when the filter already has its own $or.
export function scoped(filter, scope) {
  return scope.$or ? { $and: [filter, scope] } : filter;
}

// Categories, attendance and chat belong to exactly one place: a company, or the Main profile itself.
export const ownCompany = (req) => ({ company: req.company });

// Projects: the Main profile lists all of them; a company lists the ones this person placed in it.
export function teamScope(req) {
  return req.company
    ? { members: { $elemMatch: { user: req.user.id, company: req.company } } }
    : { "members.user": req.user.id };
}

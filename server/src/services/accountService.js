import Activity from "../models/Activity.js";
import Announcement from "../models/Announcement.js";
import Attachment from "../models/Attachment.js";
import Attendance from "../models/Attendance.js";
import Category from "../models/Category.js";
import ChatMessage from "../models/ChatMessage.js";
import ChatRead from "../models/ChatRead.js";
import Company from "../models/Company.js";
import Comment from "../models/Comment.js";
import Discussion from "../models/Discussion.js";
import Goal from "../models/Goal.js";
import GoalUpdate from "../models/GoalUpdate.js";
import Milestone from "../models/Milestone.js";
import Notification from "../models/Notification.js";
import PushSubscription from "../models/PushSubscription.js";
import Reminder from "../models/Reminder.js";
import Resource from "../models/Resource.js";
import Support from "../models/Support.js";
import Task from "../models/Task.js";
import Team from "../models/Team.js";
import TeamEvent from "../models/TeamEvent.js";
import TeamInvite from "../models/TeamInvite.js";
import TeamMessage from "../models/TeamMessage.js";
import User from "../models/User.js";

// Everything that belongs to a team and nobody else, used when the last member leaves.
async function wipeTeam(teamId) {
  const byTeam = { team: teamId };
  await Promise.all(
    [Activity, Announcement, Attachment, Comment, Discussion, Goal, GoalUpdate, Milestone, Notification, Resource, Support, Task, TeamEvent, TeamInvite, TeamMessage, ChatRead].map(
      (m) => m.deleteMany(byTeam)
    )
  );
  await Team.deleteOne({ _id: teamId });
}

// Leaves every project. A project that would be left empty is deleted with everything in it; one that would be left
// without a Leader makes its longest-standing Manager (or member) the Leader. Work shared with others stays for them.
async function leaveAllTeams(userId) {
  const id = String(userId);
  const teams = await Team.find({ "members.user": userId });
  for (const team of teams) {
    team.members = team.members.filter((m) => String(m.user) !== id);
    if (team.members.length === 0) {
      await wipeTeam(team._id);
      continue;
    }
    if (!team.members.some((m) => m.role === "leader")) {
      const heir = team.members.find((m) => m.role === "manager") || team.members[0];
      heir.role = "leader";
      heir.title = null;
    }
    await team.save();
  }
  return teams.length;
}

// Deletes the tasks matching a filter, with their reminders, comments and files.
async function deleteTasks(filter) {
  const found = await Task.find(filter).select("_id");
  const ids = found.map((t) => t._id);
  await Promise.all([
    Reminder.deleteMany({ task: { $in: ids } }),
    Comment.deleteMany({ task: { $in: ids } }),
    Attachment.deleteMany({ task: { $in: ids } }),
    Task.deleteMany({ _id: { $in: ids } }),
  ]);
  return ids.length;
}

// The person's own tasks that are not in a project, with their categories.
export async function clearPersonalTasks(userId) {
  const count = await deleteTasks({ user: userId, team: null });
  await Category.deleteMany({ user: userId });
  return count;
}

// Leaves every project and removes what the person did inside them (their tasks there, messages, comments, files).
export async function clearProjects(userId) {
  const projects = await leaveAllTeams(userId);
  const tasks = await deleteTasks({ user: userId, team: { $ne: null } });
  await Task.updateMany({ participants: userId }, { $pull: { participants: userId } });
  await Promise.all([
    Comment.deleteMany({ author: userId }),
    TeamMessage.deleteMany({ author: userId }),
    GoalUpdate.deleteMany({ author: userId }),
    Announcement.deleteMany({ author: userId }),
    Attachment.deleteMany({ uploadedBy: userId }),
    ChatRead.deleteMany({ user: userId }),
    Notification.deleteMany({ user: userId }),
    TeamInvite.deleteMany({ $or: [{ user: userId }, { invitedBy: userId }] }),
  ]);
  // Shared work that pointed at them: leave it, but nobody is "responsible" any more.
  await Promise.all([
    Goal.updateMany({ owner: userId }, { $set: { owner: null } }),
    Goal.updateMany({ contributors: userId }, { $pull: { contributors: userId } }),
    Milestone.updateMany({ owner: userId }, { $set: { owner: null } }),
    Support.updateMany({ assignee: userId }, { $set: { assignee: null } }),
    Discussion.updateMany({ resolvedBy: userId }, { $set: { resolvedBy: null } }),
    TeamMessage.updateMany({ pinnedBy: userId }, { $set: { pinnedBy: null } }),
    TeamMessage.updateMany({ mentions: userId }, { $pull: { mentions: userId } }),
    Activity.updateMany({ actor: userId }, { $set: { actor: null } }),
  ]);
  return { projects, tasks };
}

// Permanently removes a person and what is only theirs. Work shared with a project stays for the others.
export async function deleteAccount(userId) {
  await clearProjects(userId);
  await clearPersonalTasks(userId);
  await Promise.all([
    ChatMessage.deleteMany({ user: userId }),
    PushSubscription.deleteMany({ user: userId }),
    Attendance.deleteMany({ user: userId }),
    Company.deleteMany({ user: userId }),
    Notification.deleteMany({ user: userId }),
  ]);
  await User.deleteOne({ _id: userId });
}

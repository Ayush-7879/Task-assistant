import { Router } from "express";
import rateLimit from "express-rate-limit";
import { asyncHandler as h } from "../middleware/asyncHandler.js";
import { requireAuth } from "../middleware/auth.js";
import mongoose from "mongoose";
import Team from "../models/Team.js";
import { canEdit } from "../services/teamService.js";
import { listTeams, createTeam, getTeam, renameTeam, deleteTeam, addMembers, changeRole, removeMember, cancelInvite } from "../controllers/teamController.js";
import {
  listTeamTasks, createTeamTask, getTeamTask, updateTeamTask, deleteTeamTask, setTaskStatus, timerAction,
  listComments, addComment, uploadAttachment, downloadAttachment, deleteAttachment, exportTeamTasks, exportProjectsTasks,
} from "../controllers/teamTaskController.js";
import { overview, calendar, createEvent, deleteEvent, activity, assistant } from "../controllers/teamExtrasController.js";
import {
  listGoals, createGoal, getGoal, updateGoal, deleteGoal, createMilestone, updateMilestone, deleteMilestone, postUpdate, deleteUpdate,
} from "../controllers/teamGoalController.js";
import {
  listSupport, createSupport, getSupport, updateSupport, takeSupport, deleteSupport, uploadSupportFile, downloadSupportFile, deleteSupportFile,
} from "../controllers/teamSupportController.js";
import {
  listDiscussions, createDiscussion, getDiscussion, addReply, updateDiscussion, deleteDiscussion,
  listResources, getResource, createResource, updateResource, deleteResource, uploadResourceFile, downloadResourceFile, deleteResourceFile,
  listAnnouncements, createAnnouncement, deleteAnnouncement,
} from "../controllers/teamCommunityController.js";

import {
  listChannels, listMessages, sendMessage, editMessage, deleteMessage, reactMessage, pinMessage, setTyping, downloadFile, linkTask, assist,
} from "../controllers/teamChatController.js";

const router = Router();
router.use(requireAuth);

// The AI assistant costs money per call: 30 a hour per person.
const assistantLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.user.id,
  skip: () => process.env.DISABLE_RATE_LIMIT === "1",
  message: { error: { code: "TOO_MANY_REQUESTS", message: "The assistant limit for this hour is reached. Try again later." } },
});

// View-only members can read everything but cannot change tasks, goals, events, announcements or resources.
// (They can still comment, chat, ask for help and leave the team.) A Manager can switch anyone between View and Edit.
const EDIT_AREAS = /^\/(tasks(?!\/[^/]+\/comments)|goals|events|announcements|resources)(\/|$)/;
router.use(
  "/:id",
  h(async (req, res, next) => {
    if (req.method === "GET" || !mongoose.isValidObjectId(req.params.id) || !EDIT_AREAS.test(req.path)) return next();
    const team = await Team.findById(req.params.id).select("members");
    const me = team?.members.find((m) => String(m.user) === String(req.user.id));
    if (me && !canEdit(me)) {
      return res.status(403).json({ error: { code: "VIEW_ONLY", message: "You have View access only. Ask a Manager for Edit access." } });
    }
    next();
  })
);

// Teams and members
router.get("/", h(listTeams));
router.post("/", h(createTeam));
router.get("/:id", h(getTeam));
router.put("/:id", h(renameTeam));
router.delete("/:id", h(deleteTeam));
router.post("/:id/members", h(addMembers));
router.delete("/:id/invites/:inviteId", h(cancelInvite));
router.put("/:id/members/:userId", h(changeRole));
router.delete("/:id/members/:userId", h(removeMember));

// Dashboard, activity, assistant
router.get("/:id/overview", h(overview));
router.get("/:id/activity", h(activity));
router.post("/:id/assistant", assistantLimit, h(assistant));

// Tasks
router.post("/export", h(exportProjectsTasks));
router.post("/:id/export", h(exportTeamTasks));
router.get("/:id/tasks", h(listTeamTasks));
router.post("/:id/tasks", h(createTeamTask));
router.get("/:id/tasks/:taskId", h(getTeamTask));
router.put("/:id/tasks/:taskId", h(updateTeamTask));
router.delete("/:id/tasks/:taskId", h(deleteTeamTask));
router.post("/:id/tasks/:taskId/status", h(setTaskStatus));
router.post("/:id/tasks/:taskId/timer", h(timerAction));
router.get("/:id/tasks/:taskId/comments", h(listComments));
router.post("/:id/tasks/:taskId/comments", h(addComment));
router.post("/:id/tasks/:taskId/attachments", h(uploadAttachment));
router.get("/:id/tasks/:taskId/attachments/:fileId", h(downloadAttachment));
router.delete("/:id/tasks/:taskId/attachments/:fileId", h(deleteAttachment));

// Goals and calendar
router.get("/:id/goals", h(listGoals));
router.post("/:id/goals", h(createGoal));
router.get("/:id/goals/:gid", h(getGoal));
router.put("/:id/goals/:gid", h(updateGoal));
router.delete("/:id/goals/:gid", h(deleteGoal));
router.post("/:id/goals/:gid/milestones", h(createMilestone));
router.put("/:id/goals/:gid/milestones/:mid", h(updateMilestone));
router.delete("/:id/goals/:gid/milestones/:mid", h(deleteMilestone));
router.post("/:id/goals/:gid/updates", h(postUpdate));
router.delete("/:id/goals/:gid/updates/:uid", h(deleteUpdate));

// Help requests, Ask a Teammate and goal blockers
router.get("/:id/support", h(listSupport));
router.post("/:id/support", h(createSupport));
router.get("/:id/support/:sid", h(getSupport));
router.put("/:id/support/:sid", h(updateSupport));
router.post("/:id/support/:sid/take", h(takeSupport));
router.delete("/:id/support/:sid", h(deleteSupport));
router.post("/:id/support/:sid/attachments", h(uploadSupportFile));
router.get("/:id/support/:sid/attachments/:fileId", h(downloadSupportFile));
router.delete("/:id/support/:sid/attachments/:fileId", h(deleteSupportFile));

// Discussion board, shared resources, announcements
router.get("/:id/discussions", h(listDiscussions));
router.post("/:id/discussions", h(createDiscussion));
router.get("/:id/discussions/:did", h(getDiscussion));
router.put("/:id/discussions/:did", h(updateDiscussion));
router.delete("/:id/discussions/:did", h(deleteDiscussion));
router.post("/:id/discussions/:did/replies", h(addReply));
// Team chat (the Discussion section)
router.get("/:id/chat/channels", h(listChannels));
router.put("/:id/chat/messages/:mid", h(editMessage));
router.delete("/:id/chat/messages/:mid", h(deleteMessage));
router.post("/:id/chat/messages/:mid/react", h(reactMessage));
router.post("/:id/chat/messages/:mid/pin", h(pinMessage));
router.post("/:id/chat/messages/:mid/task", h(linkTask));
router.get("/:id/chat/messages/:mid/attachments/:fileId", h(downloadFile));
router.get("/:id/chat/:channel/messages", h(listMessages));
router.post("/:id/chat/:channel/messages", h(sendMessage));
router.post("/:id/chat/:channel/typing", h(setTyping));
router.post("/:id/chat/:channel/ai", assistantLimit, h(assist));

router.get("/:id/resources", h(listResources));
router.post("/:id/resources", h(createResource));
router.get("/:id/resources/:rid", h(getResource));
router.put("/:id/resources/:rid", h(updateResource));
router.delete("/:id/resources/:rid", h(deleteResource));
router.post("/:id/resources/:rid/attachments", h(uploadResourceFile));
router.get("/:id/resources/:rid/attachments/:fileId", h(downloadResourceFile));
router.delete("/:id/resources/:rid/attachments/:fileId", h(deleteResourceFile));
router.get("/:id/announcements", h(listAnnouncements));
router.post("/:id/announcements", h(createAnnouncement));
router.delete("/:id/announcements/:aid", h(deleteAnnouncement));
router.get("/:id/calendar", h(calendar));
router.post("/:id/events", h(createEvent));
router.delete("/:id/events/:eventId", h(deleteEvent));

export default router;

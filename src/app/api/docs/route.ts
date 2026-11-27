import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const spec = {
    openapi: "3.0.3",
    info: {
      title: "Wetroo Meet API",
      version: "1.0.0",
      description:
        "Comprehensive REST API documentation for Wetroo Meet video conferencing, LiveKit SFU room orchestration, interactive dual-layer whiteboard, real-time chat, and participant presence management.",
      contact: {
        name: "Wetroo Meeting Engineering Team",
        url: "https://meet.wetroo.com",
      },
    },
    servers: [
      {
        url: "http://localhost:3000",
        description: "Local Development Server",
      },
      {
        url: "https://meet.wetroo.com",
        description: "Production Deployment",
      },
    ],
    tags: [
      {
        name: "Meetings",
        description: "Meeting lifecycle management: scheduling, instant meeting generation, room locking, whiteboard state toggling, and room termination.",
      },
      {
        name: "Tokens & Admission",
        description: "LiveKit SFU AccessToken generation with signed JWT grants for audio, video, data channel, and host administration.",
      },
      {
        name: "Participants",
        description: "Participant presence heartbeat, participant queries, hand raising, audio mute/unmute, camera control, and room kicking/leaving.",
      },
      {
        name: "Chat & Files",
        description: "In-meeting text messaging, private messaging, attachment uploads (multipart/form-data), and chat history retrieval.",
      },
      {
        name: "Whiteboard",
        description: "Dual-layer collaborative whiteboard persistence, drawing elements JSON, theme selection, and canvas reset.",
      },
      {
        name: "Notes",
        description: "Meeting agenda notes and in-person conference notes storage and retrieval.",
      },
      {
        name: "Polls",
        description: "Interactive meeting polls, participant voting, percentage calculation, and poll lifecycle management.",
      },
    ],
    paths: {
      "/api/meetings": {
        get: {
          tags: ["Meetings"],
          summary: "Query meetings by calendar date, meeting ID, or recent list",
          description:
            "Fetches meetings scheduled for a specific date (YYYY-MM-DD), retrieves details and active participant count for a specific meeting ID, or returns the 10 most recent meetings.",
          parameters: [
            {
              name: "date",
              in: "query",
              required: false,
              schema: { type: "string", example: "2026-11-26" },
              description: "Date filter in YYYY-MM-DD format for calendar view.",
            },
            {
              name: "mid",
              in: "query",
              required: false,
              schema: { type: "string", example: "9324622637" },
              description: "10-digit meeting ID to fetch specific meeting details and active participant count.",
            },
          ],
          responses: {
            "200": {
              description: "Successful query response",
              content: {
                "application/json": {
                  schema: {
                    oneOf: [
                      { $ref: "#/components/schemas/MeetingDetailResponse" },
                      { $ref: "#/components/schemas/MeetingListResponse" },
                    ],
                  },
                },
              },
            },
            "404": {
              description: "Meeting not found",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/ErrorResponse" },
                },
              },
            },
            "500": {
              description: "Database or internal server error",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/ErrorResponse" },
                },
              },
            },
          },
        },
        post: {
          tags: ["Meetings"],
          summary: "Create, schedule, lock, toggle whiteboard, or end meeting",
          description:
            "Performs meeting management actions based on the `action` field: `create_later`, `create_instant`, `create`, `lock`, `toggle_whiteboard`, or `end`.",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  oneOf: [
                    { $ref: "#/components/schemas/MeetingCreateLaterRequest" },
                    { $ref: "#/components/schemas/MeetingCreateInstantRequest" },
                    { $ref: "#/components/schemas/MeetingActionRequest" },
                  ],
                },
              },
            },
          },
          responses: {
            "200": {
              description: "Action executed successfully",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      success: { type: "boolean", example: true },
                      meeting_id: { type: "string", example: "9324622637" },
                      formatted_id: { type: "string", example: "932-462-2637" },
                      url: { type: "string", example: "http://localhost:3000/join?mid=9324622637" },
                      status: { type: "string", example: "active" },
                      is_locked: { type: "boolean", example: false },
                      whiteboard_active: { type: "boolean", example: true },
                      whiteboard_collab: { type: "boolean", example: false },
                    },
                  },
                },
              },
            },
            "400": {
              description: "Missing or invalid parameters",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/ErrorResponse" },
                },
              },
            },
          },
        },
        delete: {
          tags: ["Meetings"],
          summary: "End or delete a meeting",
          description: "Marks a meeting as ended and terminates the meeting room.",
          parameters: [
            {
              name: "mid",
              in: "query",
              required: true,
              schema: { type: "string", example: "9324622637" },
              description: "10-digit meeting ID.",
            },
          ],
          responses: {
            "200": {
              description: "Meeting successfully ended",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      success: { type: "boolean", example: true },
                      meeting_id: { type: "string", example: "9324622637" },
                      status: { type: "string", example: "ended" },
                    },
                  },
                },
              },
            },
          },
        },
      },
      "/api/token": {
        get: {
          tags: ["Tokens & Admission"],
          summary: "Mint LiveKit SFU JWT AccessToken (Query Parameters)",
          description:
            "Validates meeting admission, upserts participant presence in MySQL, and returns a cryptographically signed LiveKit JWT token granting SFU audio, video, and data channels.",
          parameters: [
            {
              name: "room",
              in: "query",
              required: true,
              schema: { type: "string", example: "9324622637" },
              description: "Meeting ID or room identifier.",
            },
            {
              name: "username",
              in: "query",
              required: false,
              schema: { type: "string", example: "Abhishek Mukherjee" },
              description: "Display name of the joining user.",
            },
            {
              name: "isHost",
              in: "query",
              required: false,
              schema: { type: "string", example: "true" },
              description: "Whether the user joins with host privileges ('true' or 'false').",
            },
            {
              name: "title",
              in: "query",
              required: false,
              schema: { type: "string", example: "Scheduled meeting" },
              description: "Meeting title.",
            },
          ],
          responses: {
            "200": {
              description: "Valid LiveKit token generated",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/TokenResponse" },
                },
              },
            },
            "403": {
              description: "Meeting locked by host; access denied",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/ErrorResponse" },
                },
              },
            },
          },
        },
        post: {
          tags: ["Tokens & Admission"],
          summary: "Mint LiveKit SFU JWT AccessToken (JSON Body)",
          description: "Generates signed LiveKit JWT access token via JSON payload.",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/TokenRequest" },
              },
            },
          },
          responses: {
            "200": {
              description: "Valid LiveKit token generated",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/TokenResponse" },
                },
              },
            },
          },
        },
      },
      "/api/participants": {
        get: {
          tags: ["Participants"],
          summary: "List all active participants in a meeting",
          description:
            "Returns active participants who checked in within the last 45 seconds, sorted with host first, hands raised, and chronological join order.",
          parameters: [
            {
              name: "mid",
              in: "query",
              required: true,
              schema: { type: "string", example: "9324622637" },
              description: "Meeting ID.",
            },
          ],
          responses: {
            "200": {
              description: "List of active participants",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/ParticipantListResponse" },
                },
              },
            },
          },
        },
        post: {
          tags: ["Participants"],
          summary: "Presence heartbeat, hand raise, mute, camera toggle, kick, leave",
          description:
            "Executes participant lifecycle actions: `heartbeat` (15s interval), `raise_hand`, `lower_all`, `mute`, `stop_cam`, `kick`, `leave`.",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ParticipantActionRequest" },
              },
            },
          },
          responses: {
            "200": {
              description: "Participant action executed successfully",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      success: { type: "boolean", example: true },
                      is_locked: { type: "boolean", example: false },
                      whiteboard_active: { type: "boolean", example: false },
                      whiteboard_collab: { type: "boolean", example: false },
                      hand_raised: { type: "boolean", example: true },
                      is_muted: { type: "boolean", example: true },
                    },
                  },
                },
              },
            },
          },
        },
      },
      "/api/chat": {
        get: {
          tags: ["Chat & Files"],
          summary: "Get chat message history",
          description:
            "Retrieves public messages and private messages where the requesting user is the sender or recipient.",
          parameters: [
            {
              name: "mid",
              in: "query",
              required: true,
              schema: { type: "string", example: "9324622637" },
              description: "Meeting ID.",
            },
            {
              name: "user_id",
              in: "query",
              required: false,
              schema: { type: "string", example: "user_a1b2c3" },
              description: "Current user ID to filter private chat messages.",
            },
          ],
          responses: {
            "200": {
              description: "Chat history list",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      success: { type: "boolean", example: true },
                      count: { type: "integer", example: 5 },
                      messages: {
                        type: "array",
                        items: { $ref: "#/components/schemas/ChatMessage" },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        post: {
          tags: ["Chat & Files"],
          summary: "Send a chat message or upload an attachment file",
          description:
            "Post JSON payload to send text message or send multipart/form-data with 'attachment' file to upload attachments.",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ChatMessageSendRequest" },
              },
              "multipart/form-data": {
                schema: {
                  type: "object",
                  properties: {
                    attachment: {
                      type: "string",
                      format: "binary",
                      description: "File to upload and share in meeting chat.",
                    },
                  },
                  required: ["attachment"],
                },
              },
            },
          },
          responses: {
            "200": {
              description: "Message sent or file uploaded",
              content: {
                "application/json": {
                  schema: {
                    oneOf: [
                      {
                        type: "object",
                        properties: {
                          success: { type: "boolean", example: true },
                          message_id: { type: "string", example: "m_1795690072634_a1b2" },
                          created_at: { type: "string", example: "2026-11-26T11:00:00.000Z" },
                        },
                      },
                      { $ref: "#/components/schemas/FileUploadResponse" },
                    ],
                  },
                },
              },
            },
          },
        },
        delete: {
          tags: ["Chat & Files"],
          summary: "Delete a message or clear meeting chat",
          description: "Deletes a specific message by message_id or clears all messages in the meeting.",
          parameters: [
            {
              name: "mid",
              in: "query",
              required: true,
              schema: { type: "string", example: "9324622637" },
            },
            {
              name: "message_id",
              in: "query",
              required: false,
              schema: { type: "string", example: "m_1795690072634_a1b2" },
            },
          ],
          responses: {
            "200": {
              description: "Message deleted or chat cleared",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      success: { type: "boolean", example: true },
                      meeting_id: { type: "string", example: "9324622637" },
                      deleted: { type: "boolean", example: true },
                    },
                  },
                },
              },
            },
          },
        },
      },
      "/api/whiteboard": {
        get: {
          tags: ["Whiteboard"],
          summary: "Load whiteboard canvas elements and state",
          description:
            "Fetches dual-layer whiteboard state including serialized drawing elements JSON, theme (white, dark, grid), collaborative flag, and active state.",
          parameters: [
            {
              name: "mid",
              in: "query",
              required: true,
              schema: { type: "string", example: "9324622637" },
              description: "Meeting ID.",
            },
          ],
          responses: {
            "200": {
              description: "Whiteboard session state",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/WhiteboardSession" },
                },
              },
            },
          },
        },
        post: {
          tags: ["Whiteboard"],
          summary: "Save whiteboard canvas elements and settings",
          description: "Persists freehand strokes, shapes, text, sticky notes, theme, and collaborative mode.",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/WhiteboardSaveRequest" },
              },
            },
          },
          responses: {
            "200": {
              description: "Whiteboard saved successfully",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      success: { type: "boolean", example: true },
                      meeting_id: { type: "string", example: "9324622637" },
                      theme: { type: "string", example: "white" },
                      collaborative: { type: "boolean", example: true },
                      is_active: { type: "boolean", example: true },
                      saved_at: { type: "string", example: "2026-11-26T11:00:00.000Z" },
                    },
                  },
                },
              },
            },
          },
        },
        delete: {
          tags: ["Whiteboard"],
          summary: "Clear whiteboard canvas elements",
          description: "Resets elements to empty array for the specified meeting.",
          parameters: [
            {
              name: "mid",
              in: "query",
              required: true,
              schema: { type: "string", example: "9324622637" },
            },
          ],
          responses: {
            "200": {
              description: "Whiteboard canvas cleared",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      success: { type: "boolean", example: true },
                      meeting_id: { type: "string", example: "9324622637" },
                      cleared: { type: "boolean", example: true },
                    },
                  },
                },
              },
            },
          },
        },
      },
      "/api/notes": {
        get: {
          tags: ["Notes"],
          summary: "Retrieve meeting agenda notes or in-person conference notes",
          description: "Fetches persisted notes for a meeting ID or general in-person notes.",
          parameters: [
            {
              name: "mid",
              in: "query",
              required: false,
              schema: { type: "string", example: "9324622637" },
              description: "Meeting ID (default: 'general').",
            },
            {
              name: "type",
              in: "query",
              required: false,
              schema: { type: "string", example: "meeting", enum: ["meeting", "in_person"] },
              description: "Note category.",
            },
          ],
          responses: {
            "200": {
              description: "Notes retrieved successfully",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/MeetingNotes" },
                },
              },
            },
          },
        },
        post: {
          tags: ["Notes"],
          summary: "Save meeting or in-person notes",
          description: "Stores rich or plain text notes in database.",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/NotesSaveRequest" },
              },
            },
          },
          responses: {
            "200": {
              description: "Notes saved successfully",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      success: { type: "boolean", example: true },
                      meeting_id: { type: "string", example: "9324622637" },
                      notes: { type: "string", example: "Discussed Q4 roadmap and client deliverables." },
                      updated_at: { type: "string", example: "2026-11-26T11:00:00.000Z" },
                    },
                  },
                },
              },
            },
          },
        },
        delete: {
          tags: ["Notes"],
          summary: "Clear meeting notes",
          description: "Removes saved notes for the given meeting ID and type.",
          parameters: [
            {
              name: "mid",
              in: "query",
              required: false,
              schema: { type: "string", example: "9324622637" },
            },
            {
              name: "type",
              in: "query",
              required: false,
              schema: { type: "string", example: "meeting" },
            },
          ],
          responses: {
            "200": {
              description: "Notes cleared",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      success: { type: "boolean", example: true },
                      message: { type: "string", example: "Notes cleared" },
                    },
                  },
                },
              },
            },
          },
        },
      },
      "/api/polls": {
        get: {
          tags: ["Polls"],
          summary: "Fetch all polls for a meeting",
          description: "Returns polls with options, vote counts, percentage calculations, and user's voted option index.",
          parameters: [
            {
              name: "mid",
              in: "query",
              required: true,
              schema: { type: "string", example: "4829153307" },
              description: "Meeting ID.",
            },
            {
              name: "userId",
              in: "query",
              required: false,
              schema: { type: "string", example: "user_me" },
              description: "Current participant identity to highlight user's vote.",
            },
          ],
          responses: {
            "200": {
              description: "List of polls",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      polls: {
                        type: "array",
                        items: {
                          type: "object",
                          properties: {
                            id: { type: "integer", example: 1 },
                            q: { type: "string", example: "Which date works best for launch?" },
                            by: { type: "string", example: "Jacquelin Roy" },
                            creator_id: { type: "string", example: "user_p1" },
                            open: { type: "boolean", example: true },
                            opts: {
                              type: "array",
                              items: {
                                type: "array",
                                items: { oneOf: [{ type: "string" }, { type: "integer" }] },
                                example: ["Tue, 9 Dec", 34],
                              },
                            },
                            mine: { type: "integer", nullable: true, example: 0 },
                            totalVotes: { type: "integer", example: 104 },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        post: {
          tags: ["Polls"],
          summary: "Create poll, record vote, or end poll",
          description: "Action-based endpoint: `create` (new poll), `vote` (cast/update vote), or `end` (close poll).",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    action: { type: "string", enum: ["create", "vote", "end"], example: "vote" },
                    mid: { type: "string", example: "4829153307" },
                    question: { type: "string", example: "Should we livestream the keynote?" },
                    options: { type: "array", items: { type: "string" }, example: ["Yes", "No"] },
                    poll_id: { type: "integer", example: 1 },
                    user_id: { type: "string", example: "user_me" },
                    opt_index: { type: "integer", example: 0 },
                  },
                },
              },
            },
          },
          responses: {
            "200": {
              description: "Poll action successful",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      success: { type: "boolean", example: true },
                      message: { type: "string", example: "Vote recorded successfully" },
                    },
                  },
                },
              },
            },
          },
        },
        delete: {
          tags: ["Polls"],
          summary: "Delete a poll",
          description: "Removes a poll and all associated votes and options.",
          parameters: [
            {
              name: "id",
              in: "query",
              required: true,
              schema: { type: "integer", example: 1 },
            },
          ],
          responses: {
            "200": {
              description: "Poll deleted",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      success: { type: "boolean", example: true },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
    components: {
      schemas: {
        Meeting: {
          type: "object",
          properties: {
            id: { type: "integer", example: 1 },
            meeting_id: { type: "string", example: "9324622637" },
            title: { type: "string", example: "Scheduled meeting" },
            host_name: { type: "string", example: "Abhishek Mukherjee" },
            host_user_id: { type: "string", example: "user_host_123" },
            status: { type: "string", enum: ["waiting", "active", "ended"], example: "active" },
            is_locked: { type: "boolean", example: false },
            whiteboard_active: { type: "boolean", example: false },
            whiteboard_collab: { type: "boolean", example: false },
            scheduled_date: { type: "string", format: "date", example: "2026-11-26" },
            scheduled_time: { type: "string", format: "time", example: "10:00:00" },
            created_at: { type: "string", format: "date-time" },
          },
        },
        MeetingDetailResponse: {
          type: "object",
          properties: {
            success: { type: "boolean", example: true },
            exists: { type: "boolean", example: true },
            meeting: { $ref: "#/components/schemas/Meeting" },
            active_count: { type: "integer", example: 3 },
          },
        },
        MeetingListResponse: {
          type: "object",
          properties: {
            success: { type: "boolean", example: true },
            date: { type: "string", example: "2026-11-26" },
            meetings: {
              type: "array",
              items: { $ref: "#/components/schemas/Meeting" },
            },
          },
        },
        MeetingCreateLaterRequest: {
          type: "object",
          required: ["action"],
          properties: {
            action: { type: "string", enum: ["create_later"], example: "create_later" },
            title: { type: "string", example: "Sprint Sync" },
            host_name: { type: "string", example: "Sarah Jenkins" },
            host_user_id: { type: "string", example: "user_sarah" },
            date: { type: "string", format: "date", example: "2026-11-27" },
            time: { type: "string", format: "time", example: "14:30:00" },
          },
        },
        MeetingCreateInstantRequest: {
          type: "object",
          required: ["action"],
          properties: {
            action: { type: "string", enum: ["create_instant"], example: "create_instant" },
            title: { type: "string", example: "Instant meeting" },
            host_name: { type: "string", example: "Host" },
            host_user_id: { type: "string", example: "user_host_99" },
          },
        },
        MeetingActionRequest: {
          type: "object",
          required: ["action", "mid"],
          properties: {
            action: {
              type: "string",
              enum: ["create", "lock", "toggle_whiteboard", "end"],
              example: "lock",
            },
            mid: { type: "string", example: "9324622637" },
            title: { type: "string", example: "Sales meeting" },
            host_name: { type: "string", example: "Host" },
            locked: { type: "boolean", example: true },
            active: { type: "boolean", example: true },
            collaborative: { type: "boolean", example: false },
          },
        },
        TokenRequest: {
          type: "object",
          required: ["room"],
          properties: {
            room: { type: "string", example: "9324622637" },
            username: { type: "string", example: "Sarah Jenkins" },
            userId: { type: "string", example: "user_sarah_123" },
            isHost: { type: "boolean", example: true },
            title: { type: "string", example: "Executive Briefing" },
          },
        },
        TokenResponse: {
          type: "object",
          properties: {
            success: { type: "boolean", example: true },
            token: {
              type: "string",
              example: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
              description: "Signed LiveKit JWT access token for WebRTC connection.",
            },
            url: { type: "string", example: "wss://test-uarv3c17.livekit.cloud" },
            room: { type: "string", example: "room_9324622637" },
            mid: { type: "string", example: "9324622637" },
            userId: { type: "string", example: "user_host_123" },
            username: { type: "string", example: "Sarah Jenkins" },
            isHost: { type: "boolean", example: true },
            meeting: {
              type: "object",
              properties: {
                id: { type: "integer", example: 10 },
                title: { type: "string", example: "Executive Briefing" },
                host_name: { type: "string", example: "Sarah Jenkins" },
                is_locked: { type: "boolean", example: false },
                status: { type: "string", example: "active" },
              },
            },
          },
        },
        Participant: {
          type: "object",
          properties: {
            user_id: { type: "string", example: "user_ayaan_456" },
            name: { type: "string", example: "Ayan" },
            role: { type: "string", enum: ["host", "cohost", "guest"], example: "guest" },
            is_muted: { type: "boolean", example: false },
            is_camera_off: { type: "boolean", example: false },
            hand_raised: { type: "boolean", example: false },
            status: { type: "string", example: "joined" },
            joined_at: { type: "string", format: "date-time" },
            last_seen: { type: "string", format: "date-time" },
          },
        },
        ParticipantListResponse: {
          type: "object",
          properties: {
            success: { type: "boolean", example: true },
            count: { type: "integer", example: 3 },
            participants: {
              type: "array",
              items: { $ref: "#/components/schemas/Participant" },
            },
          },
        },
        ParticipantActionRequest: {
          type: "object",
          required: ["action", "mid", "user_id"],
          properties: {
            action: {
              type: "string",
              enum: ["heartbeat", "raise_hand", "lower_all", "mute", "stop_cam", "kick", "leave"],
              example: "heartbeat",
            },
            mid: { type: "string", example: "9324622637" },
            user_id: { type: "string", example: "user_guest_1" },
            name: { type: "string", example: "Ayan" },
            role: { type: "string", example: "guest" },
            is_muted: { type: "boolean", example: false },
            is_camera_off: { type: "boolean", example: false },
            hand_raised: { type: "boolean", example: false },
            target_user_id: { type: "string", example: "user_guest_2" },
            hand: { type: "boolean", example: true },
            muted: { type: "boolean", example: true },
          },
        },
        ChatMessage: {
          type: "object",
          properties: {
            message_id: { type: "string", example: "m_1795690072634_a1b2" },
            from_user_id: { type: "string", example: "user_ayan" },
            from_name: { type: "string", example: "Ayan" },
            from_avatar: { type: "string", example: "/img/avatars/a27.svg" },
            to_user_id: { type: "string", nullable: true, example: null },
            message: { type: "string", example: "Hello everyone!" },
            file_url: { type: "string", nullable: true, example: null },
            file_name: { type: "string", nullable: true, example: null },
            file_size: { type: "string", nullable: true, example: null },
            is_system: { type: "boolean", example: false },
            created_at: { type: "string", example: "04:32 PM" },
          },
        },
        ChatMessageSendRequest: {
          type: "object",
          required: ["mid", "from_user_id", "from_name"],
          properties: {
            mid: { type: "string", example: "9324622637" },
            from_user_id: { type: "string", example: "user_host" },
            from_name: { type: "string", example: "Abhishek Mukherjee" },
            to_user_id: { type: "string", nullable: true, example: null },
            message: { type: "string", example: "Welcome to the meeting!" },
            file_url: { type: "string", nullable: true },
            file_name: { type: "string", nullable: true },
            file_size: { type: "string", nullable: true },
          },
        },
        FileUploadResponse: {
          type: "object",
          properties: {
            success: { type: "boolean", example: true },
            file_url: { type: "string", example: "/uploads/att_1795690072_q8w9e0.pdf" },
            file_name: { type: "string", example: "Q4_Financial_Report.pdf" },
            file_size: { type: "string", example: "512 KB" },
          },
        },
        WhiteboardSession: {
          type: "object",
          properties: {
            success: { type: "boolean", example: true },
            meeting_id: { type: "string", example: "9324622637" },
            elements: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  id: { type: "string", example: "el_1" },
                  type: { type: "string", example: "rectangle" },
                  x: { type: "number", example: 100 },
                  y: { type: "number", example: 150 },
                  color: { type: "string", example: "#2F6BFF" },
                  lineWidth: { type: "number", example: 2 },
                },
              },
            },
            theme: { type: "string", enum: ["white", "dark", "grid"], example: "white" },
            collaborative: { type: "boolean", example: true },
            is_active: { type: "boolean", example: true },
            updated_by: { type: "string", example: "user_host" },
            updated_at: { type: "string", format: "date-time" },
          },
        },
        WhiteboardSaveRequest: {
          type: "object",
          required: ["mid"],
          properties: {
            mid: { type: "string", example: "9324622637" },
            elements: { type: "array", items: { type: "object" } },
            theme: { type: "string", example: "white" },
            collaborative: { type: "boolean", example: true },
            is_active: { type: "boolean", example: true },
            user_id: { type: "string", example: "user_host" },
          },
        },
        MeetingNotes: {
          type: "object",
          properties: {
            success: { type: "boolean", example: true },
            meeting_id: { type: "string", example: "9324622637" },
            note_type: { type: "string", example: "meeting" },
            notes: { type: "string", example: "<h3>Meeting Action Items</h3><ul><li>Deploy Next.js build</li></ul>" },
            updated_by: { type: "string", example: "user_host" },
            updated_at: { type: "string", format: "date-time" },
          },
        },
        NotesSaveRequest: {
          type: "object",
          required: ["notes"],
          properties: {
            mid: { type: "string", example: "9324622637" },
            type: { type: "string", example: "meeting" },
            notes: { type: "string", example: "Key discussion points and deliverables..." },
            user_id: { type: "string", example: "user_host" },
          },
        },
        ErrorResponse: {
          type: "object",
          properties: {
            error: { type: "string", example: "Meeting not found" },
            status: { type: "integer", example: 404 },
          },
        },
      },
    },
  };

  return NextResponse.json(spec, {
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
    },
  });
}

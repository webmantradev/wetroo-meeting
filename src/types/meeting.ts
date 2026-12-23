export interface MeetingRecord {
  id: number;
  meeting_id: string;
  title: string;
  host_name: string;
  host_user_id: string;
  passcode?: string | null;
  status: "waiting" | "active" | "ended";
  is_locked: boolean | number;
  whiteboard_active: boolean | number;
  whiteboard_collab: boolean | number;
  scheduled_date?: string | null;
  scheduled_time?: string | null;
  created_at: string;
  updated_at?: string;
  meeting_date?: string;
  meeting_time?: string;
  has_ai_notes?: boolean | number;
  review_count?: number;
  review_avg?: number | null;
}

export interface MeetingReviewRecord {
  id: number;
  meeting_id: string;
  reviewer_name: string;
  rating: number;
  tags?: string | null;
  comment?: string | null;
  created_at: string;
}

export interface ParticipantRecord {
  id: number;
  meeting_id: string;
  user_id: string;
  name: string;
  role: "host" | "cohost" | "guest";
  is_muted: boolean | number;
  is_camera_off: boolean | number;
  hand_raised: boolean | number;
  status: "waiting" | "joined" | "left";
  joined_at: string;
  last_seen: string;
}

export interface ChatMessageRecord {
  id?: number;
  meeting_id: string;
  message_id: string;
  from_user_id: string;
  from_name: string;
  from_avatar?: string;
  to_user_id?: string | null;
  message?: string | null;
  file_url?: string | null;
  file_name?: string | null;
  file_size?: string | null;
  is_system?: boolean | number;
  created_at: string;
}

export interface WhiteboardSessionRecord {
  id: number;
  meeting_id: string;
  elements_json: string;
  theme: string;
  collaborative: boolean | number;
  is_active: boolean | number;
  updated_by?: string | null;
  updated_at: string;
}

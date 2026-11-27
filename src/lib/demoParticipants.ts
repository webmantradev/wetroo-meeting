export interface DemoPerson {
  id: string;
  userId: string;
  name: string;
  rawName: string;
  avatar: string;
  status: string;
  mic: boolean;
  cam: boolean;
  hand: boolean;
  cohost: boolean;
  isHost: boolean;
  isLocal: boolean;
  camTrack?: any;
}

const FIRST = [
  "Jacquelin", "Robert", "Ratan", "Jane", "Mohammed", "Benjamin", "Sutton",
  "Chandler", "Watson", "Bella", "Christopher", "James", "Henry", "Isabella",
  "Ross", "Sophia", "Peter", "Grace", "Nicole", "Mira", "Aarav", "Priya",
  "Liam", "Olivia", "Noah", "Emma", "Arjun", "Zara", "Ethan", "Ava", "Kabir",
  "Maya", "Lucas", "Anaya", "Daniel", "Chloe"
];

const LAST = [
  "Roy", "Klein", "Sharma", "Charlotte", "Fahadh", "Stone", "Joey", "Bing",
  "Jack", "Stephen", "Moore", "Patrick", "Liam", "Reyes", "Kevin", "Mathew",
  "Parker", "Edwards", "Shah", "Kapoor", "Mehta", "Iyer", "Nair", "Brooks",
  "Fernandes", "Kim", "Rao"
];

const STATUSES = [
  "Joined 10 mins ago",
  "Just 10 mins ago",
  "Joined 8 mins ago",
  "Joined 12 mins ago",
  "Joined 5 mins ago",
  "Joined 2 mins ago"
];

export function generateDemoPeople(count: number = 128, meName: string = "You"): DemoPerson[] {
  const list: DemoPerson[] = [
    {
      id: "me",
      userId: "user_me",
      name: meName || "You",
      rawName: meName || "You",
      isLocal: true,
      avatar: "/img/avatars/a1.svg",
      status: "Just now",
      mic: true,
      cam: true,
      hand: false,
      cohost: false,
      isHost: true,
    },
  ];

  const used: Record<string, boolean> = {};
  for (let i = 1; i <= count; i++) {
    const f = FIRST[(i - 1) % FIRST.length];
    let li = (i * 7 + Math.floor(i / FIRST.length)) % LAST.length;
    let l = LAST[li];
    if (f === "James" && i === 12) {
      l = "Patrick";
    }
    while (used[f + " " + l]) {
      li = (li + 1) % LAST.length;
      l = LAST[li];
    }
    used[f + " " + l] = true;

    const isJaneKlein = f === "Jane" && l === "Klein";

    list.push({
      id: "p" + i,
      userId: "user_p" + i,
      name: f + " " + l,
      rawName: f + " " + l,
      avatar: "/img/avatars/a" + ((i % 31) + 2) + ".svg",
      status: STATUSES[i % STATUSES.length],
      mic: i % 9 === 3,
      cam: !(i % 11 === 5 || i % 13 === 7),
      hand: isJaneKlein, // Jane Klein has raised hand by default to match prototype state
      cohost: i === 2,
      isHost: false,
      isLocal: false,
    });
  }

  return list;
}

export function getOrderedParticipants<T extends { id: string; userId?: string; hand?: boolean; isLocal?: boolean }>(
  participants: T[],
  pinnedId: string | null = null
): T[] {
  if (!participants.length) return [];
  const me = participants.find((p) => p.isLocal) || participants[0];
  const others = participants.filter((p) => p !== me);

  others.sort((a, b) => {
    const aPin = a.id === pinnedId || a.userId === pinnedId ? 1 : 0;
    const bPin = b.id === pinnedId || b.userId === pinnedId ? 1 : 0;
    if (aPin !== bPin) return bPin - aPin;

    const aHand = a.hand ? 1 : 0;
    const bHand = b.hand ? 1 : 0;
    return bHand - aHand;
  });

  return [me, ...others];
}

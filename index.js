import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import * as chrono from 'chrono-node';
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  Client,
  EmbedBuilder,
  Events,
  FileUploadBuilder,
  GatewayIntentBits,
  LabelBuilder,
  MessageFlags,
  ModalBuilder,
  PermissionFlagsBits,
  REST,
  Routes,
  SlashCommandBuilder,
  StringSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle,
  UserSelectMenuBuilder,
} from 'discord.js';

// ============================================================================
// 1. JSON STORAGE & IN-MEMORY DRAFTS
// ============================================================================
const DB_FILE = 'events.json';
const ARCHIVE_FILE = 'archived_events.json';
const DEFAULT_TIMEZONE = 'Europe/London';
const AUTO_THREAD_LEAD_MINUTES = 15; // 15-minute reminder + check-in re-prompt
const LOBBY_THREAD_LEAD_MINUTES = 60; // lobby thread is created 1 hour before start
const BACKED_OUT_WINDOW_SECONDS = 60 * 60;
const GUIDES_CHANNEL_ID = '1334819504387260467';
const GUIDES_CHANNEL_URL = 'https://discord.com/channels/1217794860359221368/1334819504387260467';
const CREATE_EVENT_BUTTON_ID = 'quick_create_event';
const pendingDrafts = new Map();
const pendingAttendeeAdds = new Map();
const channelPromptMessages = new Map();
const channelSortQueues = new Map();

const COLOR_PRESETS = [
  { label: 'Discord Blurple', value: '5865F2', emoji: '🟦' },
  { label: 'Emerald Green', value: '57F287', emoji: '🟩' },
  { label: 'Gold / Amber', value: 'FEE75C', emoji: '🟨' },
  { label: 'Tangerine Orange', value: 'F39C12', emoji: '🟧' },
  { label: 'Crimson Red', value: 'ED4245', emoji: '🟥' },
  { label: 'Hot Pink', value: 'EB459E', emoji: '🩷' },
  { label: 'Royal Purple', value: '9B59B6', emoji: '🟪' },
  { label: 'Lavender', value: 'B39DDB', emoji: '🪻' },
  { label: 'Cyan / Teal', value: '1ABC9C', emoji: '🩵' },
  { label: 'Mint Aqua', value: '2ECC71', emoji: '🌿' },
  { label: 'Coral Sunset', value: 'FF7043', emoji: '🌅' },
  { label: 'Slate Steel', value: '607D8B', emoji: '🩶' },
];

const TAG_OPTIONS = [
  { label: 'No Tag', value: 'none', emoji: '🔇' },
  { label: '@raids', value: 'raids', emoji: '⚔️' },
  { label: '@dungeons', value: 'dungeons', emoji: '🗝️' },
];

// Auto-matched banner images by raid/dungeon/pantheon keyword & variations
// (used when no custom image URL or uploaded file is provided)
const ACTIVITY_IMAGES = [
  {
    keywords: [
      'epic desert perpetual',
      'epic dp',
      'edp',
      'dp epic',
      'desert perpetual epic',
    ],
    url: 'https://cdn.discordapp.com/attachments/1563341774666334428/1573453485830176878/all-disabled-items-destiny-2-desert-perpetual-epic-raid-race-1.png?ex=6b021040&is=6b00bec0&hm=34ddd11acf3539b6ae5f6c4c106e9b1dd7f0f329c0cf713477fde93e6735866f&',
  },
  {
    keywords: [
      'desert perpetual',
      'the desert perpetual',
      'dp',
    ],
    url: 'https://cdn.discordapp.com/attachments/1403673556226801707/1403673556595769393/the-desert-perpetual-raid-guide-destiny-2_feature.jpg?ex=6b020f1e&is=6b00bd9e&hm=0cc8c3439ec999b09338a1a7d12d65e0e8dba9e28733e65bc18c18790b26125c&',
  },
  {
    keywords: [
      "salvation's edge",
      'salvations edge',
      'salvation edge',
      'se',
      'witness',
      'the witness',
    ],
    url: 'https://cdn.discordapp.com/attachments/1335182512011477042/1335182512393027628/IMG_7786.webp?ex=6b020f5d&is=6b00bddd&hm=3426b16c6d440db53b30b0bd6adb90d09b9f9c0d0d8e424d6ea7bbe3f83c2eba&',
  },
  {
    keywords: [
      'vow of the disciple',
      'vow of disciple',
      'vow',
      'votd',
      'disciple',
      'rhulk',
    ],
    url: 'https://cdn.discordapp.com/attachments/1335181436763766824/1335181437128933489/IMG_7780.jpg?ex=6b020e5d&is=6b00bcdd&hm=2018fcd3d0dc32bb9775ee88365eb4d68245a888fd4669453d533132b7aff12c&',
  },
  {
    keywords: [
      'root of nightmares',
      'root of nightmare',
      'root',
      'ron',
      'nezarec',
    ],
    url: 'https://cdn.discordapp.com/attachments/1335181585581867028/1335181585850568724/IMG_7781.webp?ex=6b020e80&is=6b00bd00&hm=eb4bb2e6584f52051e210cf289f3d7aa55a4d6a34962e125617dcc716e934146&',
  },
  {
    keywords: [
      'deep stone crypt',
      'deep stone',
      'dsc',
      'crypt',
      'taniks',
      'atraks',
    ],
    url: 'https://cdn.discordapp.com/attachments/1335181181066678304/1335181181322268723/IMG_7779.jpg?ex=6b020e20&is=6b00bca0&hm=e81889979dd0dca729f3a4a3a84b816fc0ca533aa3a88073a51633909777cadd&',
  },
  {
    keywords: [
      "king's fall",
      'kings fall',
      'king fall',
      'kf',
      'oryx',
    ],
    url: 'https://cdn.discordapp.com/attachments/1335182006534930432/1335182007034056744/IMG_7736.webp?ex=6b020ee4&is=6b00bd64&hm=57c3dcb809c2c938065630e1e6d20358d7e19457ebd4ca44c84fffc4dbd2ee84&',
  },
  {
    keywords: [
      "crota's end",
      'crotas end',
      'crota end',
      'crota',
      'ce',
    ],
    url: 'https://cdn.discordapp.com/attachments/1335182313524297789/1335182313851457577/IMG_7785.jpg?ex=6b020f2e&is=6b00bdae&hm=da65aac1f38dee012b724228af2dbb77da794ad254544e118d07560da0029dd1&',
  },
  {
    keywords: [
      'vault of glass',
      'vault',
      'vog',
      'atheon',
    ],
    url: 'https://cdn.discordapp.com/attachments/1335181894756864011/1335181894953992262/IMG_7782.jpg?ex=6b020eca&is=6b00bd4a&hm=d8db9fa669e667a6ec3f3bfb09a90273ea70ab868e96adc8506550489acf5b56&',
  },
  {
    keywords: [
      'last wish',
      'lw',
      'riven',
    ],
    url: 'https://cdn.discordapp.com/attachments/1334819849658175499/1334819849918091305/IMG_7772.webp?ex=6b020f1b&is=6b00bd9b&hm=a54d0540cdcc8318b847fb8583304659536e377d43ce007546879d52b9b9a7f4&',
  },
  {
    keywords: [
      'garden of salvation',
      'garden',
      'gos',
      'sanctified mind',
    ],
    url: 'https://cdn.discordapp.com/attachments/1334918802068078662/1334918802265079912/IMG_7777.jpg?ex=6b01c284&is=6b007104&hm=dce7b37fe826acb7a4215c9c0994f1c10c1eb38aa0602b88180a76448a2668ee&',
  },
  {
    keywords: [
      'pantheon calus resplendent',
      'calus resplendent',
      'pantheon calus',
      'pcr',
      'resplendent',
      'calus',
      'pantheon morgeth surpassing',
      'morgeth surpassing',
      'pantheon morgeth',
      'pms',
      'surpassing',
      'morgeth',
      'pantheon insurrection prime',
      'insurrection prime',
      'pantheon insurrection',
      'pip',
      'insurrection',
      'pantheon',
    ],
    url: 'https://cdn.discordapp.com/attachments/1551871287696166962/1551871288056881162/Pantheon_Header.png?ex=6b01fd83&is=6b00ac03&hm=35bb2e25b1d89072b75b14d8d1485f6ae945fe7e497b3372cd36144cfd9ec04f&',
  },
  {
    keywords: [
      'leviathan',
      'the leviathan',
      'levi',
    ],
    url: 'https://cdn.discordapp.com/attachments/1551869129202343937/1551869130175414313/Leviathan_Raid_Thumb.png?ex=6b01fb80&is=6b00aa00&hm=0a4e3067db76d7e930e54f04d35dcd90494f7e6b096478294444c7236c072ba5&',
  },
  {
    keywords: [
      'eater of worlds',
      'eater of world',
      'eater',
      'eow',
      'argos',
    ],
    url: 'https://cdn.discordapp.com/attachments/1551869604114993223/1551869608716271646/resize.png?ex=6b01fbf3&is=6b00aa73&hm=4f434a5c6c3056b8a3e61161477f535ee3cd1da0f190250aaf4f2da85fb3a0e3&',
  },
  {
    keywords: [
      'spire of stars',
      'spire of star',
      'sos',
      'ca uor',
      "ca'uor",
    ],
    url: 'https://cdn.discordapp.com/attachments/1551869804246466620/1551869804389077102/SpireofStarsTEMP.png?ex=6b01fc21&is=6b00aaa1&hm=08ce306240746e6898a3d22cd7efb632ca25ddc3165cf788ecf3bea5b485ea63&',
  },
  {
    keywords: [
      'scourge of the past',
      'scourge of past',
      'scourge',
      'sotp',
    ],
    url: 'https://cdn.discordapp.com/attachments/1551869994927792150/1551869995150082111/Past.png?ex=6b01fc4f&is=6b00aacf&hm=4cf1c33341ad8154064ae1f31aa8a96cfcba89600f551fc33a715693dcd1011c&',
  },
  {
    keywords: [
      'crown of sorrow',
      'crown of sorrows',
      'crown',
      'cos',
      'gahlran',
    ],
    url: 'https://cdn.discordapp.com/attachments/1551870189778243685/1551870189967118377/COS.png?ex=6b01fc7d&is=6b00aafd&hm=28250cd93a4f2ef8656f32dfa3719caa15faaac5dfb8b1e19e43b7cf3dea249e&',
  },
  {
    keywords: [
      'equilibrium',
      'eq',
    ],
    url: 'https://cdn.discordapp.com/attachments/1563341774666334428/1573455046971105322/1200px-EquilibriumTemple.webp.png?ex=6b0211b4&is=6b00c034&hm=51daa790dbbea876a80ad5cc8e8be9fc4b2ae56b633daba702f8d1bb60aaa99f&',
  },
  {
    keywords: [
      'sundered doctrine',
      'sundered',
      'doctrine',
      'sd',
    ],
    url: 'https://cdn.discordapp.com/attachments/1563341774666334428/1573455223895105768/SunderedDoctrineArt.png?ex=6b0211de&is=6b00c05e&hm=86e45a7410c42305c2bffddea9527ed458742ac78750c7e5d2b68041a573643d&',
  },
  {
    keywords: [
      "vesper's host",
      'vespers host',
      'vesper host',
      'vespers',
      'vesper',
      'vh',
      'raneiks',
    ],
    url: 'https://cdn.discordapp.com/attachments/1563341774666334428/1573455376823885885/2024_Vespers_Host_Press_Kit_Wallpapers_COMPRESSED_003.png?ex=6b021203&is=6b00c083&hm=4f2f2f1b322e0a97eda4426638257a13e22e25e050f49750001f641e3dbeb2e8&',
  },
  {
    keywords: [
      "warlord's ruin",
      'warlords ruin',
      'warlord ruin',
      'warlords',
      'warlord',
      'wr',
      'vrhasi',
    ],
    url: 'https://cdn.discordapp.com/attachments/1563341774666334428/1573455497460195398/58cljqarns3c1.png?ex=6b02121f&is=6b00c09f&hm=d69373f0449fcf8c839655f8eed3ee6dcabeb3c90894e8b0504bedd1ecf2d245&',
  },
  {
    keywords: [
      'ghosts of the deep',
      'ghost of the deep',
      'ghosts of deep',
      'ghosts',
      'gotd',
      'simmumah',
    ],
    url: 'https://cdn.discordapp.com/attachments/1563341774666334428/1573455629329371227/1200px-GhostsOfTheDeepMAIN.png?ex=6b02123f&is=6b00c0bf&hm=e9c8bdde56147feb71edb9423b9b15580f51ec5fd3aa13bb36ccbed5bd8e5539&',
  },
  {
    keywords: [
      'spire of the watcher',
      'spire of watcher',
      'watcher',
      'sotw',
      'persys',
    ],
    url: 'https://cdn.discordapp.com/attachments/1563341774666334428/1573455773554708520/1200px-WATCHERdungeon.png?ex=6b021261&is=6b00c0e1&hm=3981df01dd6e8c58dd48d8bfa6f55e0a37948fb222c4ecc73d0f514f256eec39&',
  },
  {
    keywords: [
      'duality',
      'du',
      'caiatl',
    ],
    url: 'https://cdn.discordapp.com/attachments/1563341774666334428/1573455952412409937/duality-dungeon-guide-destiny-2_feature.png?ex=6b02128c&is=6b00c10c&hm=8500b3b5bab0a565d00e4c05eb8985b112500e5cc77db7d8dfa1234c0ced5475&',
  },
  {
    keywords: [
      'grasp of avarice',
      'grasp',
      'avarice',
      'goa',
      'avarikus',
    ],
    url: 'https://cdn.discordapp.com/attachments/1563341774666334428/1573456126379299028/1200px-GraspofAvariceMain.png?ex=6b0212b5&is=6b00c135&hm=a9e62ee42ae7e2190de9c8ad83115b2e2aeff0493e11162ba44eafb3c3afd406&',
  },
  {
    keywords: [
      'prophecy',
      'pr',
      'kell echo',
    ],
    url: 'https://cdn.discordapp.com/attachments/1563341774666334428/1573456261608116250/1200px-Prophecy5.png?ex=6b0212d6&is=6b00c156&hm=0012029c3d4c2c0f9c8c89ff3d69d8fd77a7b15b81f4f0c1227c0f2d57cbb74d&',
  },
  {
    keywords: [
      'pit of heresy',
      'pit',
      'heresy',
      'poh',
      'zulmak',
    ],
    url: 'https://cdn.discordapp.com/attachments/1563341774666334428/1573456385453072554/1200px-PitofHersey2.png?ex=6b0212f3&is=6b00c173&hm=2811da40823ec886da430bac29d26fdd20cb957517924851fad3d93823d749f5&',
  },
  {
    keywords: [
      'shattered throne',
      'shattered',
      'throne',
      'st',
      'dul incaru',
      'dûl incaru',
    ],
    url: 'https://cdn.discordapp.com/attachments/1563341774666334428/1573456554072477716/1200px-ShatteredThrone1.png?ex=6b02131b&is=6b00c19b&hm=d03556c4e1ebb94af514a7238d62dc33741532b308dac980acfc5821a8b19122&',
  },
];

function normalizeTitle(str) {
  return (str ?? '')
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function matchesKeyword(normalizedTitle, rawKeyword) {
  const kw = normalizeTitle(rawKeyword);
  if (!kw) return false;
  const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`(?:^|\\s)${escaped}(?:$|\\s)`);
  return regex.test(normalizedTitle);
}

function resolveEventImage(title, customImageUrl) {
  if (customImageUrl && isValidImageUrl(customImageUrl)) {
    return customImageUrl.trim();
  }
  const normalized = normalizeTitle(title);
  if (!normalized) return null;

  for (const entry of ACTIVITY_IMAGES) {
    if (entry.keywords.some((kw) => matchesKeyword(normalized, kw))) {
      return entry.url;
    }
  }
  return null;
}

function isImageAttachment(attachment) {
  if (!attachment) return false;
  if (attachment.contentType && attachment.contentType.startsWith('image/')) {
    return true;
  }
  return /\.(png|jpe?g|gif|webp|avif)(\?.*)?$/i.test(attachment.name ?? '');
}

function getActorDisplayName(interactionOrMember, user = null) {
  const member = interactionOrMember?.member ?? interactionOrMember;
  const resolvedUser = user ?? interactionOrMember?.user ?? member?.user ?? null;
  const name =
    member?.displayName ??
    resolvedUser?.globalName ??
    resolvedUser?.username ??
    null;
  return name ? String(name).trim() : null;
}

function escapeMarkdownLinkText(text) {
  return String(text ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/\[/g, '\\[')
    .replace(/\]/g, '\\]')
    .replace(/\r?\n/g, ' ')
    .trim();
}

function formatParticipantLabel(signup) {
  const cleanName = escapeMarkdownLinkText(signup?.display_name);
  if (cleanName) {
    return `[${cleanName}](https://discord.com/users/${signup.user_id})`;
  }
  return `<@${signup.user_id}>`;
}

function normalizeEventChannels(store) {
  const configured = (process.env.EVENTS_CHANNEL_ID ?? '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);
  store.event_channels = [...new Set([
    ...(Array.isArray(store.event_channels) ? store.event_channels : []),
    ...Object.values(store.events ?? {}).map((ev) => ev?.channel_id),
    ...configured,
  ].filter(Boolean))];
  return store;
}

function loadStore() {
  if (!fs.existsSync(DB_FILE)) {
    const initial = normalizeEventChannels({ events: {}, signups: {}, event_channels: [] });
    fs.writeFileSync(DB_FILE, JSON.stringify(initial, null, 2));
    return initial;
  }
  try {
    return normalizeEventChannels(JSON.parse(fs.readFileSync(DB_FILE, 'utf8')));
  } catch {
    return normalizeEventChannels({ events: {}, signups: {}, event_channels: [] });
  }
}

function saveStore(store) {
  normalizeEventChannels(store);
  fs.writeFileSync(DB_FILE, JSON.stringify(store, null, 2));
}

function createEvent(event) {
  const store = loadStore();
  store.events[event.id] = { ...event, message_id: null, thread_id: null, reminded: 0 };
  store.signups[event.id] = {};
  if (event.channel_id && !store.event_channels.includes(event.channel_id)) {
    store.event_channels.push(event.channel_id);
  }
  saveStore(store);
}

function updatePublishedEvent(eventId, updates) {
  const store = loadStore();
  const ev = store.events[eventId];
  if (!ev) return null;

  ev.title = updates.title;
  ev.when_raw = updates.when_raw;
  ev.start_unix = updates.start_unix;
  ev.description = updates.description;
  ev.accepted_cap = updates.accepted_cap;
  saveStore(store);
  return ev;
}

function deleteEventRecord(eventId) {
  const store = loadStore();
  const ev = store.events[eventId];
  if (!ev) return null;

  delete store.events[eventId];
  delete store.signups[eventId];
  saveStore(store);
  return ev;
}

function loadArchiveStore() {
  if (!fs.existsSync(ARCHIVE_FILE)) {
    const initial = { archived: [] };
    fs.writeFileSync(ARCHIVE_FILE, JSON.stringify(initial, null, 2));
    return initial;
  }
  try {
    return JSON.parse(fs.readFileSync(ARCHIVE_FILE, 'utf8'));
  } catch {
    return { archived: [] };
  }
}

function saveArchiveStore(archiveStore) {
  fs.writeFileSync(ARCHIVE_FILE, JSON.stringify(archiveStore, null, 2));
}

function archiveEventRecord(eventId, completedByUserId = null) {
  const store = loadStore();
  const ev = store.events[eventId];
  if (!ev) return null;

  const eventSignups = store.signups[eventId] ?? {};
  const archiveStore = loadArchiveStore();
  const archivedEntry = {
    ...ev,
    status: 'completed',
    completed_at: Math.floor(Date.now() / 1000),
    completed_by: completedByUserId ?? ev.host_id,
    signups: Object.values(eventSignups),
  };

  archiveStore.archived.unshift(archivedEntry);
  saveArchiveStore(archiveStore);

  delete store.events[eventId];
  delete store.signups[eventId];
  saveStore(store);

  return archivedEntry;
}

function setEventMessageAndThread(eventId, messageId, threadId) {
  const store = loadStore();
  if (!store.events[eventId]) return;
  store.events[eventId].message_id = messageId;
  if (threadId !== undefined) {
    store.events[eventId].thread_id = threadId ?? null;
  }
  saveStore(store);
}

function updateSignupDisplayName(eventId, userId, displayName) {
  if (!displayName) return;
  const store = loadStore();
  const entry = store.signups?.[eventId]?.[userId];
  if (!entry || entry.display_name === displayName) return;
  entry.display_name = displayName;
  saveStore(store);
}

function getEventWithDetails(eventId) {
  const store = loadStore();
  const event = store.events[eventId];
  if (!event) return null;

  const signupsMap = store.signups[eventId] ?? {};
  const signups = Object.values(signupsMap).sort((a, b) => a.signed_up_at - b.signed_up_at);
  return { event, signups };
}

function getKnownEventChannelIds() {
  return new Set(loadStore().event_channels);
}

function isKnownEventChannel(channelId) {
  return getKnownEventChannelIds().has(channelId);
}

function promoteNextWaitlist(store, eventId) {
  const event = store.events[eventId];
  if (!event || event.accepted_cap <= 0) return null;

  const signupsMap = store.signups[eventId] ?? {};
  const acceptedCount = Object.values(signupsMap).filter((s) => s.status === 'accepted').length;
  if (acceptedCount >= event.accepted_cap) return null;

  const next = Object.values(signupsMap)
    .filter((s) => s.status === 'waitlist')
    .sort((a, b) => a.signed_up_at - b.signed_up_at)[0];

  if (!next) return null;

  next.status = 'accepted';
  // Fresh confirmation: clear any earlier check-in response from a previous stint in Accepted.
  delete next.checkin_status;
  delete next.checkin_responded_at;
  next.promoted_from_waitlist_at = Math.floor(Date.now() / 1000);
  return next.user_id;
}

function isWithinBackedOutWindow(event, nowUnix = Math.floor(Date.now() / 1000)) {
  if (!event || typeof event.start_unix !== 'number') return false;
  return event.start_unix - nowUnix <= BACKED_OUT_WINDOW_SECONDS;
}

function handleSignupAction(eventId, action, userId, hasSherpaRole, displayName = null) {
  const previousStatus = loadStore().signups?.[eventId]?.[userId]?.status ?? null;
  return withSignupAudit(
    eventId,
    userId,
    previousStatus,
    applySignupAction(eventId, action, userId, hasSherpaRole, displayName)
  );
}

function applySignupAction(eventId, action, userId, hasSherpaRole, displayName = null) {
  const store = loadStore();
  const event = store.events[eventId];
  if (!event) return { ok: false, message: 'Event no longer exists.' };

  store.signups[eventId] ??= {};
  const signupsMap = store.signups[eventId];
  const existing = signupsMap[userId];
  const resolvedName = displayName || existing?.display_name || null;
  const nowUnix = Math.floor(Date.now() / 1000);
  const within30Min = isWithinBackedOutWindow(event, nowUnix);
  let promotedUserId = null;

  // 1. Accepted button clicked
  if (action === 'accepted') {
    if (existing && (existing.status === 'accepted' || existing.status === 'waitlist')) {
      const wasAccepted = existing.status === 'accepted';
      if (wasAccepted && within30Min) {
        existing.status = 'backed_out';
        existing.is_sherpa = 0;
        existing.moved_from_accepted = false;
        if (resolvedName) existing.display_name = resolvedName;
      } else {
        delete signupsMap[userId];
      }
      saveStore(store);

      if (wasAccepted) {
        promotedUserId = promoteNextWaitlist(store, eventId);
        saveStore(store);
      }

      return {
        ok: true,
        message:
          wasAccepted && within30Min
            ? 'You left **Accepted** within 1 hour of start and were moved to **Backed-out**.'
            : 'Removed you from **Accepted**.',
        promotedUserId,
        vacatedAccepted: wasAccepted,
      };
    }

    const acceptedCount = Object.values(signupsMap).filter((s) => s.status === 'accepted').length;
    const targetStatus =
      event.accepted_cap === 0 || acceptedCount < event.accepted_cap ? 'accepted' : 'waitlist';
    const sherpaFlag = hasSherpaRole ? 1 : 0;

    signupsMap[userId] = {
      event_id: eventId,
      user_id: userId,
      display_name: resolvedName,
      status: targetStatus,
      is_sherpa: sherpaFlag,
      moved_from_accepted: false,
      signed_up_at: Date.now(),
    };
    saveStore(store);

    return {
      ok: true,
      message: sherpaFlag
        ? targetStatus === 'accepted'
          ? 'Sherpa detected! Moved you to **Accepted** and **Sherpa**.'
          : 'Accepted is full — moved you to **Waitlist** and **Sherpa**.'
        : targetStatus === 'accepted'
        ? 'Moved you to **Accepted**!'
        : 'Accepted is full — added you to the **Waitlist**.',
      promotedUserId: null,
    };
  }

  // 2. Fillers button clicked
  if (action === 'fillers') {
    if (existing?.status === 'fillers') {
      delete signupsMap[userId];
      saveStore(store);
      return { ok: true, message: 'Removed you from **Fillers**.', promotedUserId: null };
    }

    const wasAccepted = existing?.status === 'accepted';
    const shouldMarkMoved = wasAccepted || Boolean(existing?.moved_from_accepted);

    signupsMap[userId] = {
      event_id: eventId,
      user_id: userId,
      display_name: resolvedName,
      status: 'fillers',
      is_sherpa: 0,
      moved_from_accepted: shouldMarkMoved,
      signed_up_at: Date.now(),
    };

    if (wasAccepted) {
      promotedUserId = promoteNextWaitlist(store, eventId);
    }

    saveStore(store);

    return {
      ok: true,
      message: shouldMarkMoved
        ? 'Moved you to **Fillers** as `(moved)`!'
        : 'Moved you to **Fillers**!',
      promotedUserId,
      vacatedAccepted: wasAccepted,
    };
  }

  return { ok: false, message: 'Unknown signup action.' };
}

// Adds before/after signup status (for the audit log) to a signup result.
function withSignupAudit(eventId, userId, previousStatus, result) {
  if (!result?.ok) return result;
  const entry = loadStore().signups?.[eventId]?.[userId] ?? null;
  return {
    ...result,
    previousStatus,
    newStatus: entry?.status ?? null,
    isSherpa: entry?.is_sherpa === 1,
  };
}

function adminAddUserToSlot(eventId, targetUserId, targetSlot, targetHasSherpaRole, targetDisplayName = null) {
  const store = loadStore();
  const event = store.events[eventId];
  if (!event) return { ok: false, message: 'Event no longer exists.' };

  store.signups[eventId] ??= {};
  const signupsMap = store.signups[eventId];
  const existing = signupsMap[targetUserId];
  const resolvedName = targetDisplayName || existing?.display_name || null;
  let promotedUserId = null;
  const previousStatus = existing?.status ?? null;
  const auditInfo = () => ({
    previousStatus,
    newStatus: signupsMap[targetUserId]?.status ?? null,
    isSherpa: signupsMap[targetUserId]?.is_sherpa === 1,
  });

  if (targetSlot === 'fillers') {
    const wasAccepted = existing?.status === 'accepted';
    const shouldMarkMoved = wasAccepted || Boolean(existing?.moved_from_accepted);

    signupsMap[targetUserId] = {
      event_id: eventId,
      user_id: targetUserId,
      display_name: resolvedName,
      status: 'fillers',
      is_sherpa: 0,
      moved_from_accepted: shouldMarkMoved,
      signed_up_at: existing?.signed_up_at ?? Date.now(),
    };

    if (wasAccepted) {
      promotedUserId = promoteNextWaitlist(store, eventId);
    }

    saveStore(store);
    return {
      ok: true,
      message: shouldMarkMoved
        ? `Added <@${targetUserId}> to **Fillers** as \`(moved)\`.`
        : `Added <@${targetUserId}> to **Fillers**.`,
      promotedUserId,
      vacatedAccepted: wasAccepted,
      ...auditInfo(),
    };
  }

  // Default / 'accepted' slot
  if (existing?.status === 'accepted') {
    if (resolvedName && existing.display_name !== resolvedName) {
      existing.display_name = resolvedName;
      saveStore(store);
    }
    return {
      ok: true,
      message: `<@${targetUserId}> is already in **Accepted**.`,
      promotedUserId: null,
      unchanged: true,
      ...auditInfo(),
    };
  }

  const acceptedCount = Object.values(signupsMap).filter((s) => s.status === 'accepted').length;
  const resolvedStatus =
    event.accepted_cap === 0 || acceptedCount < event.accepted_cap ? 'accepted' : 'waitlist';
  const sherpaFlag = targetHasSherpaRole ? 1 : 0;

  signupsMap[targetUserId] = {
    event_id: eventId,
    user_id: targetUserId,
    display_name: resolvedName,
    status: resolvedStatus,
    is_sherpa: sherpaFlag,
    moved_from_accepted: false,
    signed_up_at: existing?.signed_up_at ?? Date.now(),
  };

  saveStore(store);
  return {
    ok: true,
    message:
      resolvedStatus === 'accepted'
        ? `Added <@${targetUserId}> to **Accepted**${sherpaFlag ? ' (Sherpa)' : ''}.`
        : `Accepted is full — added <@${targetUserId}> to the **Waitlist**${sherpaFlag ? ' (Sherpa)' : ''}.`,
    promotedUserId: null,
    ...auditInfo(),
  };
}

function adminRemoveUser(eventId, userId) {
  const store = loadStore();
  const event = store.events[eventId];
  if (!event) return { ok: false, message: 'Event not found.' };

  store.signups[eventId] ??= {};
  const signupsMap = store.signups[eventId];
  const existing = signupsMap[userId];
  if (!existing) {
    return { ok: false, message: `<@${userId}> is not signed up on this event.` };
  }

  const oldStatus = existing.status;
  delete signupsMap[userId];
  let promotedUserId = null;

  if (oldStatus === 'accepted') {
    promotedUserId = promoteNextWaitlist(store, eventId);
  }

  saveStore(store);
  return {
    ok: true,
    message: `Removed <@${userId}> from **${oldStatus}**.`,
    promotedUserId,
    previousStatus: oldStatus,
    vacatedAccepted: oldStatus === 'accepted',
  };
}

function getDueEvents(nowUnix) {
  const store = loadStore();
  return Object.values(store.events).filter(
    (ev) => ev.reminded === 0 && ev.start_unix - AUTO_THREAD_LEAD_MINUTES * 60 <= nowUnix
  );
}

function markEventReminded(eventId) {
  const store = loadStore();
  if (store.events[eventId]) {
    store.events[eventId].reminded = 1;
    saveStore(store);
  }
}

// ============================================================================
// 2. NATURAL TIMEZONE PARSER & HELPERS
// ============================================================================
function getTimezoneOffsetMinutes(timeZone, date = new Date()) {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      timeZoneName: 'shortOffset',
    }).formatToParts(date);
    const tzPart = parts.find((p) => p.type === 'timeZoneName')?.value ?? 'GMT';
    const match = tzPart.match(/GMT([+-])(\d{1,2})(?::(\d{2}))?/);
    if (!match) return 0;
    const sign = match[1] === '-' ? -1 : 1;
    const hours = parseInt(match[2], 10);
    const mins = parseInt(match[3] ?? '0', 10);
    return sign * (hours * 60 + mins);
  } catch {
    return null;
  }
}

function parseNaturalStartTime(input, timeZone = DEFAULT_TIMEZONE) {
  const trimmed = input.trim();
  if (/^\d{10}$/.test(trimmed)) return Number(trimmed);
  if (/^\d{13}$/.test(trimmed)) return Math.floor(Number(trimmed) / 1000);

  const offsetMins = getTimezoneOffsetMinutes(timeZone) ?? 0;
  const refInstant = new Date();
  const parsedDate = chrono.parseDate(
    trimmed,
    { instant: refInstant, timezone: offsetMins },
    { forwardDate: true }
  );

  if (!parsedDate || Number.isNaN(parsedDate.getTime())) return null;
  return Math.floor(parsedDate.getTime() / 1000);
}

function parseHexColor(input) {
  if (!input) return null;
  const cleaned = input.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(cleaned)) return null;
  return parseInt(cleaned, 16);
}

function isValidImageUrl(url) {
  if (!url) return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function findTagRole(guild, tagKey) {
  if (!guild || (tagKey !== 'raids' && tagKey !== 'dungeons')) return null;
  return guild.roles.cache.find((r) => r.name.toLowerCase() === tagKey) ?? null;
}

function formatTagDisplay(guild, tagKey) {
  if (tagKey !== 'raids' && tagKey !== 'dungeons') return '*None*';
  const role = findTagRole(guild, tagKey);
  return role ? `<@&${role.id}>` : `@${tagKey}`;
}

function canManageEvent(interaction, event) {
  if (!event) return false;
  if (interaction.user.id === event.host_id) return true;
  if (interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) return true;
  const roles = interaction.member?.roles?.cache;
  if (roles && roles.some((r) => r.name.toLowerCase() === 'admin')) return true;
  return false;
}

function canManageAttendees(interaction, event) {
  if (!event) return false;
  if (canManageEvent(interaction, event)) return true;
  const roles = interaction.member?.roles?.cache;
  if (roles && roles.some((r) => r.name.toLowerCase() === 'sherpa')) return true;
  return false;
}

function memberHasSherpaRole(member) {
  if (!member?.roles?.cache) return false;
  return member.roles.cache.some((r) => r.name.toLowerCase() === 'sherpa');
}

// ============================================================================
// 3. SLASH COMMAND DEFINITIONS & DEPLOYMENT (--deploy flag)
// ============================================================================
const commands = [
  new SlashCommandBuilder()
    .setName('event')
    .setDescription('Open the event builder popup'),

  new SlashCommandBuilder()
    .setName('event-clear')
    .setDescription('[Admin] Remove a user from Backed-out (or any slot) on an event')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addStringOption((opt) =>
      opt.setName('event_id').setDescription('The 8-character Event ID from the embed footer').setRequired(true)
    )
    .addUserOption((opt) =>
      opt.setName('user').setDescription('The user to clear from the event').setRequired(true)
    ),
].map((cmd) => cmd.toJSON());

if (process.argv.includes('--deploy')) {
  const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_TOKEN);
  const route = process.env.GUILD_ID
    ? Routes.applicationGuildCommands(process.env.CLIENT_ID, process.env.GUILD_ID)
    : Routes.applicationCommands(process.env.CLIENT_ID);

  console.log('Registering slash commands...');
  await rest.put(route, { body: commands });
  console.log('Slash commands registered!');
  process.exit(0);
}

// ============================================================================
// 4. MODALS, BUILDER PREVIEW & EVENT EMBED
// ============================================================================
function buildEventDetailsModal(draft = {}) {
  const modal = new ModalBuilder()
    .setCustomId(draft.draftId ? `event_modal:edit:${draft.draftId}` : 'event_modal:create')
    .setTitle(draft.draftId ? 'Edit Event Details' : 'Create Event');

  const titleInput = new TextInputBuilder()
    .setCustomId('title')
    .setLabel('Event Title')
    .setStyle(TextInputStyle.Short)
    .setPlaceholder("e.g. King's Fall or Salvation's Edge")
    .setRequired(true)
    .setMaxLength(120);
  if (draft.title) titleInput.setValue(draft.title);

  const whenInput = new TextInputBuilder()
    .setCustomId('when')
    .setLabel('When (e.g. "Tomorrow at 6pm", "Fri 8pm")')
    .setStyle(TextInputStyle.Short)
    .setPlaceholder('Tomorrow at 6pm')
    .setRequired(true)
    .setMaxLength(60);
  if (draft.whenRaw) whenInput.setValue(draft.whenRaw);

  const descInput = new TextInputBuilder()
    .setCustomId('description')
    .setLabel('Description')
    .setStyle(TextInputStyle.Paragraph)
    .setPlaceholder('Add rules, voice channel, prep notes, etc.')
    .setRequired(false)
    .setMaxLength(1000);
  if (draft.description) descInput.setValue(draft.description);

  const capInput = new TextInputBuilder()
    .setCustomId('cap')
    .setLabel('Accepted Cap (0 = unlimited)')
    .setStyle(TextInputStyle.Short)
    .setPlaceholder('0')
    .setRequired(false)
    .setMaxLength(4);
  if (typeof draft.acceptedCap === 'number') capInput.setValue(String(draft.acceptedCap));

  modal.addComponents(
    new ActionRowBuilder().addComponents(titleInput),
    new ActionRowBuilder().addComponents(whenInput),
    new ActionRowBuilder().addComponents(descInput),
    new ActionRowBuilder().addComponents(capInput)
  );

  return modal;
}

function buildPublishedEditModal(event) {
  const modal = new ModalBuilder()
    .setCustomId(`event_modal:live_edit:${event.id}`)
    .setTitle('Edit Published Event');

  const titleInput = new TextInputBuilder()
    .setCustomId('title')
    .setLabel('Event Title')
    .setStyle(TextInputStyle.Short)
    .setValue(event.title)
    .setRequired(true)
    .setMaxLength(120);

  const whenInput = new TextInputBuilder()
    .setCustomId('when')
    .setLabel('When (e.g. "Tomorrow at 6pm", "Fri 8pm")')
    .setStyle(TextInputStyle.Short)
    .setValue(event.when_raw || String(event.start_unix))
    .setRequired(true)
    .setMaxLength(60);

  const descInput = new TextInputBuilder()
    .setCustomId('description')
    .setLabel('Description')
    .setStyle(TextInputStyle.Paragraph)
    .setValue(event.description || 'Click a button below to RSVP.')
    .setRequired(false)
    .setMaxLength(1000);

  const capInput = new TextInputBuilder()
    .setCustomId('cap')
    .setLabel('Accepted Cap (0 = unlimited)')
    .setStyle(TextInputStyle.Short)
    .setValue(String(event.accepted_cap ?? 0))
    .setRequired(false)
    .setMaxLength(4);

  modal.addComponents(
    new ActionRowBuilder().addComponents(titleInput),
    new ActionRowBuilder().addComponents(whenInput),
    new ActionRowBuilder().addComponents(descInput),
    new ActionRowBuilder().addComponents(capInput)
  );

  return modal;
}

function buildAppearanceModal(draft) {
  const modal = new ModalBuilder()
    .setCustomId(`event_modal:appearance:${draft.draftId}`)
    .setTitle('Event Image');

  const fileUpload = new FileUploadBuilder()
    .setCustomId('image_file')
    .setMinValues(0)
    .setMaxValues(1)
    .setRequired(false);

  const fileLabel = new LabelBuilder()
    .setLabel('Upload Image (Phone / PC)')
    .setDescription('Pick an image from your gallery or PC files (optional)')
    .setFileUploadComponent(fileUpload);

  const imageInput = new TextInputBuilder()
    .setCustomId('image_url')
    .setLabel('Or Paste Image URL')
    .setStyle(TextInputStyle.Short)
    .setPlaceholder('https://example.com/banner.png')
    .setRequired(false)
    .setMaxLength(500);
  if (draft.imageUrl) imageInput.setValue(draft.imageUrl);

  modal.addLabelComponents(fileLabel);
  modal.addComponents(new ActionRowBuilder().addComponents(imageInput));

  return modal;
}

function buildAttendeeManagerPayload(eventId, eventTitle, selectedSlot = 'accepted') {
  const isRemove = selectedSlot === 'remove';
  const slotRow = new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(`attendees:${eventId}:slot`)
      .setPlaceholder('Choose action or group')
      .addOptions(
        {
          label: 'Accepted (or Waitlist if full)',
          value: 'accepted',
          emoji: '✅',
          default: selectedSlot === 'accepted',
        },
        {
          label: 'Fillers',
          value: 'fillers',
          emoji: '🪑',
          default: selectedSlot === 'fillers',
        },
        {
          label: 'Remove from Event',
          value: 'remove',
          emoji: '❌',
          default: isRemove,
        }
      )
  );

  const userRow = new ActionRowBuilder().addComponents(
    new UserSelectMenuBuilder()
      .setCustomId(`attendees:${eventId}:add_user`)
      .setPlaceholder(
        isRemove
          ? 'Select a member to remove from Accepted or Fillers...'
          : selectedSlot === 'fillers'
          ? 'Select a member to add to Fillers...'
          : 'Select a member to add to Accepted...'
      )
      .setMinValues(1)
      .setMaxValues(1)
  );

  return {
    content:
      `**Manage Attendees — ${eventTitle}**\n` +
      (isRemove
        ? 'Choose a member below to **remove** them from **Accepted**, **Fillers**, or the event:'
        : 'Pick whether to add a server member to **Accepted** or **Fillers** (or switch to **Remove from Event**), then choose the member below:'),
    components: [slotRow, userRow],
  };
}

function buildDraftCustomizerPayload(draftId, draft, guild = null) {
  const embedColor = parseHexColor(draft.colorHex) ?? 0x5865f2;
  const effectiveImage = resolveEventImage(draft.title, draft.imageUrl);

  const previewEmbed = new EmbedBuilder()
    .setColor(embedColor)
    .setTitle(draft.title)
    .setDescription(
      `${draft.description}\n\n` +
      `📅 **When:** <t:${draft.startUnix}:F> (<t:${draft.startUnix}:R>)\n` +
      `👑 **Host:** <@${draft.hostId}>\n` +
      `📚 **New to this activity?** Check out <#${GUIDES_CHANNEL_ID}> ([Open Link](${GUIDES_CHANNEL_URL}))\n` +
      `📣 **Publish Tag:** ${formatTagDisplay(guild, draft.tagOption)}\n` +
      `🌍 **Timezone:** \`${draft.timeZone}\` *("${draft.whenRaw}")*\n` +
      `🧵 **Auto Lobby:** Thread created 1h before start (15m reminder pings Accepted + Fillers if below cap)`
    )
    .addFields(
      {
        name: `✅ Accepted [${draft.acceptedCap > 0 ? `0/${draft.acceptedCap}` : '0'}]`,
        value: '*None*',
        inline: true,
      },
      {
        name: '📖 Sherpa [0]',
        value: '*None*',
        inline: true,
      },
      {
        name: '🪑 Fillers [0]',
        value: '*None*',
        inline: true,
      },
      {
        name: '🚫 Backed-out [0]',
        value: '*None*',
        inline: false,
      }
    )
    .setFooter({ text: 'Private Builder Preview — Only you can see this until you click Post Event' });

  if (effectiveImage) {
    previewEmbed.setImage(effectiveImage);
  }

  const colorRow = new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(`draft:${draftId}:color_preset`)
      .setPlaceholder(`Embed Color: #${draft.colorHex} (or pick a preset)`)
      .addOptions(
        COLOR_PRESETS.map((c) => ({
          label: c.label,
          value: c.value,
          emoji: c.emoji,
          default: draft.colorHex.toUpperCase() === c.value,
        }))
      )
  );

  const tagRow = new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(`draft:${draftId}:tag_option`)
      .setPlaceholder('Publish Tag: None, @raids, or @dungeons')
      .addOptions(
        TAG_OPTIONS.map((t) => ({
          label: t.label,
          value: t.value,
          emoji: t.emoji,
          default: (draft.tagOption ?? 'none') === t.value,
        }))
      )
  );

  const actionsRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`draft:${draftId}:publish`)
      .setLabel('Post Event')
      .setEmoji('🚀')
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`draft:${draftId}:edit_details`)
      .setLabel('Edit Details')
      .setEmoji('✏️')
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`draft:${draftId}:appearance`)
      .setLabel('Image')
      .setEmoji('🖼️')
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`draft:${draftId}:cancel`)
      .setLabel('Cancel')
      .setEmoji('🗑️')
      .setStyle(ButtonStyle.Danger)
  );

  return {
    content: '**Event Builder** — pick an embed color, image, and `@raids` / `@dungeons` tag below, then hit **Post Event**:',
    embeds: [previewEmbed],
    components: [colorRow, tagRow, actionsRow],
  };
}

function buildEventPayload(eventId, includePublishPing = false, guild = null) {
  const data = getEventWithDetails(eventId);
  if (!data) return null;

  const { event, signups } = data;

  const accepted = signups.filter((s) => s.status === 'accepted');
  const waitlist = signups.filter((s) => s.status === 'waitlist');
  const sherpas = signups.filter(
    (s) => s.is_sherpa === 1 && (s.status === 'accepted' || s.status === 'waitlist')
  );
  const fillers = signups.filter((s) => s.status === 'fillers');
  const backedOut = signups.filter((s) => s.status === 'backed_out');

  const capLabel = event.accepted_cap > 0 ? `${accepted.length}/${event.accepted_cap}` : `${accepted.length}`;

  const formatNumberedCompact = (list) =>
    list.length > 0
      ? list.map((u, i) => `${i + 1}. ${formatParticipantLabel(u)}${u.is_sherpa ? ' 📖' : ''}`).join('\n')
      : '*None*';

  const formatBulletCompact = (list) =>
    list.length > 0
      ? list.map((u) => `• ${formatParticipantLabel(u)}`).join('\n')
      : '*None*';

  const formatFillersCompact = (list) =>
    list.length > 0
      ? list
          .map((u, i) => `${i + 1}. ${formatParticipantLabel(u)}${u.moved_from_accepted ? ' (moved)' : ''}`)
          .join('\n')
      : '*None*';

  let acceptedField = formatNumberedCompact(accepted);
  if (waitlist.length > 0) {
    acceptedField += `\n**Waitlist (${waitlist.length}):**\n${waitlist
      .map((u, i) => `${i + 1}. ${formatParticipantLabel(u)}${u.is_sherpa ? ' 📖' : ''}`)
      .join('\n')}`;
  }

  const embedColor = parseHexColor(event.color_hex) ?? 0x5865f2;
  const effectiveImage = resolveEventImage(event.title, event.image_url);

  const embed = new EmbedBuilder()
    .setColor(embedColor)
    .setTitle(event.title)
    .setDescription(
      `${event.description}\n\n` +
      `📅 **When:** <t:${event.start_unix}:F> (<t:${event.start_unix}:R>)\n` +
      `👑 **Host:** <@${event.host_id}>\n` +
      `📚 **New to this activity?** Check out <#${GUIDES_CHANNEL_ID}> ([Open Link](${GUIDES_CHANNEL_URL}))`
    )
    .addFields(
      {
        name: `✅ Accepted [${capLabel}]`,
        value: acceptedField,
        inline: true,
      },
      {
        name: `📖 Sherpa [${sherpas.length}]`,
        value: formatBulletCompact(sherpas),
        inline: true,
      },
      {
        name: `🪑 Fillers [${fillers.length}]`,
        value: formatFillersCompact(fillers),
        inline: true,
      },
      {
        name: `🚫 Backed-out [${backedOut.length}]`,
        value: backedOut.length > 0 ? backedOut.map((u) => formatParticipantLabel(u)).join(', ') : '*None*',
        inline: false,
      }
    )
    .setFooter({ text: `Event ID: ${event.id}  •  Sherpas / @admin: Manage Attendees • Host / @admin: Edit or Delete` });

  if (effectiveImage) {
    embed.setImage(effectiveImage);
  }

  const signupRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`signup:${event.id}:accepted`)
      .setLabel('Accepted')
      .setEmoji('✅')
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`signup:${event.id}:fillers`)
      .setLabel('Fillers')
      .setEmoji('🪑')
      .setStyle(ButtonStyle.Primary)
  );

  const manageRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`manage:${event.id}:attendees`)
      .setLabel('Manage Attendees')
      .setEmoji('👥')
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`manage:${event.id}:edit`)
      .setLabel('Edit Event')
      .setEmoji('✏️')
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`manage:${event.id}:complete`)
      .setLabel('Complete Event')
      .setEmoji('✅')
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`manage:${event.id}:delete`)
      .setLabel('Delete Event')
      .setEmoji('🗑️')
      .setStyle(ButtonStyle.Danger)
  );

  let content = undefined;
  let allowedMentions = undefined;

  if (includePublishPing && (event.tag_option === 'raids' || event.tag_option === 'dungeons')) {
    const role = findTagRole(guild, event.tag_option);
    const mentionText = role ? `<@&${role.id}>` : `@${event.tag_option}`;
    content = `📣 ${mentionText} — **${event.title}** is now open for signups!`;
    if (role) {
      allowedMentions = { roles: [role.id] };
    }
  }

  return { content, allowedMentions, embeds: [embed], components: [signupRow, manageRow] };
}

function buildCreateEventPromptPayload() {
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(CREATE_EVENT_BUTTON_ID)
      .setLabel('Create Event')
      .setEmoji('➕')
      .setStyle(ButtonStyle.Success)
  );

  return {
    content: 'Want to host a run? Click below to create an event:',
    components: [row],
  };
}

async function cleanupDuplicateCreatePromptsInChannel(channel, clientUserId, keepMessageId = null) {
  if (!channel?.isTextBased()) return;
  const recentMessages = await channel.messages.fetch({ limit: 50 }).catch(() => null);
  if (!recentMessages) return;

  for (const [msgId, msg] of recentMessages) {
    if (msg.author?.id !== clientUserId) continue;
    const isPrompt = msg.components?.some((row) =>
      row.components?.some((comp) => comp.customId === CREATE_EVENT_BUTTON_ID)
    );
    if (!isPrompt) continue;
    if (keepMessageId && msgId === keepMessageId) continue;
    await msg.delete().catch(() => {});
  }
}

async function refreshCreateEventPromptAtBottom(client, channelId, guild = null) {
  if (!channelId) return;

  const prevTask = channelSortQueues.get(channelId) ?? Promise.resolve();
  const nextTask = prevTask.catch(() => {}).then(async () => {
    if (!isKnownEventChannel(channelId)) return;

    const channel =
      guild?.channels?.cache.get(channelId) ??
      (await client.channels.fetch(channelId).catch(() => null));
    if (!channel || !channel.isTextBased()) return;

    const trackedPromptId = channelPromptMessages.get(channelId) ?? null;

    if (trackedPromptId) {
      const oldPrompt = await channel.messages.fetch(trackedPromptId).catch(() => null);
      if (oldPrompt) await oldPrompt.delete().catch(() => {});
      channelPromptMessages.delete(channelId);
    }

    const promptMsg = await channel.send(buildCreateEventPromptPayload()).catch(() => null);
    if (promptMsg) {
      channelPromptMessages.set(channelId, promptMsg.id);
      await cleanupDuplicateCreatePromptsInChannel(channel, client.user?.id, promptMsg.id);
    }
  });

  channelSortQueues.set(channelId, nextTask);
  await nextTask;
}

// Descending order by start_unix: latest start time at top, soonest start time at bottom
async function reorderChannelEventsDescending(client, channelId, guild = null, publishEventId = null) {
  if (!channelId) return;

  const prevTask = channelSortQueues.get(channelId) ?? Promise.resolve();
  const nextTask = prevTask.catch(() => {}).then(async () => {
    const store = loadStore();
    const channelEvents = Object.values(store.events)
      .filter((ev) => ev.channel_id === channelId)
      .sort((a, b) => b.start_unix - a.start_unix || a.created_at - b.created_at);

    const channel =
      guild?.channels?.cache.get(channelId) ??
      (await client.channels.fetch(channelId).catch(() => null));
    if (!channel || !channel.isTextBased()) return;

    const resolvedGuild = guild ?? channel.guild ?? null;

    if (channelEvents.length === 0) {
      if (!store.event_channels.includes(channelId)) return;
      // Keep a single Create Event prompt at the bottom of an empty event channel.
      await cleanupDuplicateCreatePromptsInChannel(channel, client.user?.id, null);
    }

    for (const ev of channelEvents) {
      if (ev.message_id) {
        const oldMsg = await channel.messages.fetch(ev.message_id).catch(() => null);
        if (oldMsg) await oldMsg.delete().catch(() => {});
      }
    }

    for (const ev of channelEvents) {
      const shouldIncludePing = Boolean(publishEventId && ev.id === publishEventId);
      const payload = buildEventPayload(ev.id, shouldIncludePing, resolvedGuild);
      if (!payload) continue;

      const newMsg = await channel.send(payload).catch(() => null);
      if (newMsg) {
        setEventMessageAndThread(ev.id, newMsg.id, undefined);
      }
    }

    const trackedPromptId = channelPromptMessages.get(channelId) ?? null;
    if (trackedPromptId) {
      const oldPrompt = await channel.messages.fetch(trackedPromptId).catch(() => null);
      if (oldPrompt) await oldPrompt.delete().catch(() => {});
      channelPromptMessages.delete(channelId);
    }

    const promptMsg = await channel.send(buildCreateEventPromptPayload()).catch(() => null);
    if (promptMsg) {
      channelPromptMessages.set(channelId, promptMsg.id);
      await cleanupDuplicateCreatePromptsInChannel(channel, client.user?.id, promptMsg.id);
    }
  });

  channelSortQueues.set(channelId, nextTask);
  await nextTask;
}

async function syncEventThread(client, eventId) {
  const data = getEventWithDetails(eventId);
  if (!data || !data.event.thread_id) return;

  const channel = await client.channels.fetch(data.event.channel_id).catch(() => null);
  const thread =
    channel?.threads?.cache.get(data.event.thread_id) ??
    (await client.channels.fetch(data.event.thread_id).catch(() => null));

  if (!thread || !thread.isThread()) return;

  const activeIds = new Set(
    data.signups
      .filter((s) => s.status === 'accepted' || s.status === 'fillers')
      .map((s) => s.user_id)
  );
  activeIds.add(data.event.host_id);

  for (const userId of activeIds) {
    await thread.members.add(userId).catch(() => {});
  }

  const threadMembers = await thread.members.fetch().catch(() => null);
  if (threadMembers) {
    for (const [memberId] of threadMembers) {
      if (memberId !== client.user.id && !activeIds.has(memberId)) {
        await thread.members.remove(memberId).catch(() => {});
      }
    }
  }
}

// Create the event's lobby thread (1 hour before start) if it doesn't exist yet.
// Reuses an existing thread, including one left on the event message, so it is never double-created.
async function ensureEventLobbyThread(client, eventId) {
  const data = getEventWithDetails(eventId);
  if (!data) return null;
  const { event, signups } = data;
  const channel = await client.channels.fetch(event.channel_id).catch(() => null);
  if (!channel || !channel.isTextBased()) return null;

  let thread = null;
  let created = false;
  if (event.thread_id) {
    thread =
      channel.threads?.cache?.get(event.thread_id) ??
      (await client.channels.fetch(event.thread_id).catch(() => null));
  }

  if ((!thread || !thread.isThread()) && event.message_id && channel.type === ChannelType.GuildText) {
    const eventMsg = await channel.messages.fetch(event.message_id).catch(() => null);
    if (eventMsg?.hasThread && eventMsg.thread) {
      thread = eventMsg.thread;
      setEventMessageAndThread(event.id, event.message_id, thread.id);
    } else if (eventMsg) {
      thread = await eventMsg
        .startThread({
          name: `${event.title.slice(0, 80)} — Lobby`,
          autoArchiveDuration: 1440,
        })
        .catch((err) => {
          console.error(`[lobby] Could not create lobby thread for event ${eventId}:`, err?.message ?? err);
          return null;
        });
      if (thread) {
        created = true;
        setEventMessageAndThread(event.id, event.message_id, thread.id);
      }
    }
  }

  if (!thread || !thread.isThread()) return null;

  const acceptedIds = signups.filter((s) => s.status === 'accepted').map((s) => s.user_id);
  const fillerIds = signups.filter((s) => s.status === 'fillers').map((s) => s.user_id);
  for (const userId of new Set([event.host_id, ...acceptedIds, ...fillerIds])) {
    await thread.members.add(userId).catch(() => {});
  }
  return { thread, created };
}

// Events within 1 hour of start (or already started, matching the old reminder behaviour)
// whose lobby thread has not been set up yet.
function getDueLobbyThreadEvents(nowUnix = Math.floor(Date.now() / 1000)) {
  const store = loadStore();
  return Object.values(store.events ?? {}).filter(
    (ev) => !ev.lobby_thread_prepared && ev.start_unix - LOBBY_THREAD_LEAD_MINUTES * 60 <= nowUnix
  );
}

function markLobbyThreadPrepared(eventId) {
  const store = loadStore();
  if (!store.events?.[eventId]) return;
  store.events[eventId].lobby_thread_prepared = true;
  saveStore(store);
}

async function processDueLobbyThreads(client, nowUnix = Math.floor(Date.now() / 1000)) {
  const due = getDueLobbyThreadEvents(nowUnix);
  for (const ev of due) {
    markLobbyThreadPrepared(ev.id);
    try {
      const result = await ensureEventLobbyThread(client, ev.id);
      if (result?.created) {
        auditLog(client, ev.id, `🧵 **Automatic:** lobby thread <#${result.thread.id}> created 1 hour before start.`);
      }
    } catch (err) {
      console.error(`[lobby] Lobby thread setup failed for event ${ev.id}:`, err?.message ?? err);
    }
  }
  return due.map((ev) => ev.id);
}

async function createThreadAndNotifyAt15Min(client, eventId) {
  const data = getEventWithDetails(eventId);
  if (!data) return;

  const { event, signups } = data;
  const channel = await client.channels.fetch(event.channel_id).catch(() => null);
  if (!channel || !channel.isTextBased()) return;

  const acceptedIds = signups.filter((s) => s.status === 'accepted').map((s) => s.user_id);
  const fillerIds = signups.filter((s) => s.status === 'fillers').map((s) => s.user_id);

  const notAtCapacity = event.accepted_cap > 0 && acceptedIds.length < event.accepted_cap;
  const taggedIds = notAtCapacity ? [...acceptedIds, ...fillerIds] : acceptedIds;
  const uniqueTaggedIds = [...new Set(taggedIds)];

  // The lobby thread is normally created 1 hour before start; create it here only if missing.
  const lobby = await ensureEventLobbyThread(client, eventId);
  const thread = lobby?.thread ?? null;

  const memberIdsToAdd = new Set([event.host_id, ...uniqueTaggedIds]);
  if (thread && thread.isThread()) {
    for (const userId of memberIdsToAdd) {
      await thread.members.add(userId).catch(() => {});
    }
  }

  const mentions =
    uniqueTaggedIds.length > 0
      ? uniqueTaggedIds.map((id) => `<@${id}>`).join(' ')
      : 'No accepted signups yet.';

  const capacityNote = notAtCapacity
    ? '\n*(Event is below capacity — Fillers have been included!)*'
    : '';

  const messageBody =
    `⏰ **15-Minute Reminder:** **${event.title}** starts <t:${event.start_unix}:R> (<t:${event.start_unix}:t>)!${capacityNote}\n${mentions}`;

  if (thread && thread.isThread()) {
    await thread.send({ content: messageBody }).catch(() => {});
  } else {
    await channel.send({ content: messageBody }).catch(() => {});
  }
}


// ============================================================================
// AUDIT LOG THREADS (one thread per published event in the audit channel)
// ============================================================================
// Channel "✨│discord-updates" (Staff category). Override with AUDIT_CHANNEL_ID;
// set AUDIT_CHANNEL_ID=off (or disabled/none/0) to turn audit threads off.
const DEFAULT_AUDIT_CHANNEL_ID = '1330693999597715486';
const AUDIT_DISABLED_VALUES = new Set(['off', 'disabled', 'none', 'false', '0']);
const auditQueues = new Map();

function getAuditChannelId() {
  const raw = (process.env.AUDIT_CHANNEL_ID ?? '').trim();
  if (!raw) return DEFAULT_AUDIT_CHANNEL_ID;
  if (AUDIT_DISABLED_VALUES.has(raw.toLowerCase())) return null;
  return raw;
}

// The mapping event ID -> audit thread ID lives in a small JSON file in the same
// folder as events.json. events.json is a symlink to /data/events.json in Docker,
// so resolve it to land in the persisted /data folder.
function getAuditMapFile() {
  if (process.env.AUDIT_THREADS_FILE) return process.env.AUDIT_THREADS_FILE;
  let dir = path.dirname(path.resolve(DB_FILE));
  try {
    dir = path.dirname(fs.realpathSync(DB_FILE));
  } catch {
    // events.json not created yet; fall back to the working directory
  }
  return path.join(dir, 'audit_threads.json');
}

function loadAuditMap() {
  try {
    const parsed = JSON.parse(fs.readFileSync(getAuditMapFile(), 'utf8'));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function saveAuditMap(map) {
  const file = getAuditMapFile();
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(map, null, 2));
  fs.renameSync(tmp, file);
}

function setAuditThreadId(eventId, threadId) {
  const map = loadAuditMap();
  map[eventId] = { thread_id: threadId, created_at: Math.floor(Date.now() / 1000) };
  saveAuditMap(map);
}

function removeAuditMapping(eventId) {
  try {
    const map = loadAuditMap();
    if (!(eventId in map)) return;
    delete map[eventId];
    saveAuditMap(map);
  } catch (err) {
    console.error(`[audit] Could not update audit mapping for event ${eventId}:`, err?.message ?? err);
  }
}

// Drop mappings for events that are no longer active and were mapped over 30 days
// ago (e.g. an event removed outside the bot). Runs once on startup.
function pruneAuditMap() {
  try {
    if (!fs.existsSync(getAuditMapFile())) return;
    const map = loadAuditMap();
    const active = loadStore().events ?? {};
    const cutoff = Math.floor(Date.now() / 1000) - 30 * 24 * 3600;
    let changed = false;
    for (const [eventId, entry] of Object.entries(map)) {
      if (!active[eventId] && (entry?.created_at ?? 0) < cutoff) {
        delete map[eventId];
        changed = true;
      }
    }
    if (changed) saveAuditMap(map);
  } catch (err) {
    console.error('[audit] Could not prune audit mapping:', err?.message ?? err);
  }
}

function auditUser(userId, name = null) {
  const clean = escapeMarkdownLinkText(name);
  return clean ? `**${clean}** (<@${userId}>)` : `<@${userId}>`;
}

function auditSlotName(status) {
  return (
    { accepted: 'Accepted', waitlist: 'Waitlist', fillers: 'Fillers', backed_out: 'Backed-out' }[status] ??
    String(status ?? 'unknown')
  );
}

function auditTime(unixSeconds = Math.floor(Date.now() / 1000)) {
  return `<t:${unixSeconds}:f>`;
}

function truncateAuditText(text, max = 300) {
  const s = String(text ?? '').replace(/\s+/g, ' ').trim();
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

function buildAuditThreadName(event) {
  const suffix = ` · ${event.id}`;
  const title = String(event.title ?? 'Event').replace(/\s+/g, ' ').trim() || 'Event';
  return `📋 ${title.slice(0, 100 - 3 - suffix.length)}${suffix}`;
}

function buildAuditCreatedMessage(event, { late = false } = {}) {
  const cap = event.accepted_cap > 0 ? String(event.accepted_cap) : 'No limit';
  const tag = event.tag_option === 'raids' || event.tag_option === 'dungeons' ? `@${event.tag_option}` : 'None';
  const lines = [
    late
      ? `📋 **Audit log started** for **${escapeMarkdownLinkText(event.title)}** (event \`${event.id}\`, originally published ${auditTime(event.created_at)})`
      : `🆕 ${auditTime()} — **Event created** by ${auditUser(event.host_id)}`,
    `**Title:** ${escapeMarkdownLinkText(event.title)}`,
    `**When:** <t:${event.start_unix}:F> (${truncateAuditText(event.when_raw, 100)})`,
    `**Accepted cap:** ${cap}`,
    `**Tag:** ${tag}`,
    `**Channel:** <#${event.channel_id}>`,
    `**Description:** ${truncateAuditText(event.description, 500)}`,
  ];
  return lines.join('\n');
}

async function fetchAuditChannel(client) {
  const channelId = getAuditChannelId();
  if (!channelId) return null;
  const channel = await client.channels.fetch(channelId).catch((err) => {
    console.error(`[audit] Could not fetch audit channel ${channelId}:`, err?.message ?? err);
    return null;
  });
  if (!channel) return null;
  if (channel.type !== ChannelType.GuildText && channel.type !== ChannelType.GuildAnnouncement) {
    console.error(`[audit] Audit channel ${channelId} is not a text channel (type ${channel.type}).`);
    return null;
  }
  return channel;
}

async function createAuditThread(client, event, { late = false } = {}) {
  const channel = await fetchAuditChannel(client);
  if (!channel) return null;
  const thread = await channel.threads
    .create({
      name: buildAuditThreadName(event),
      autoArchiveDuration: 10080,
      type: ChannelType.PublicThread,
      reason: `Audit log for event ${event.id}`,
    })
    .catch((err) => {
      console.error(`[audit] Could not create audit thread for event ${event.id}:`, err?.message ?? err);
      return null;
    });
  if (!thread) return null;
  try {
    setAuditThreadId(event.id, thread.id);
  } catch (err) {
    console.error(`[audit] Could not save audit thread mapping for event ${event.id}:`, err?.message ?? err);
  }
  await thread
    .send({ content: buildAuditCreatedMessage(event, { late }), allowedMentions: { parse: [] } })
    .catch((err) => console.error(`[audit] Could not post to audit thread ${thread.id}:`, err?.message ?? err));
  return thread;
}

async function fetchAuditThread(client, threadId) {
  const thread = await client.channels.fetch(threadId).catch(() => null);
  return thread && thread.isThread() ? thread : null;
}

// Queue audit work per event so entries are posted in the order actions happened,
// and so audit failures can never throw into event handling.
function queueAuditTask(eventId, task) {
  const prev = auditQueues.get(eventId) ?? Promise.resolve();
  const next = prev
    .catch(() => {})
    .then(task)
    .catch((err) => console.error(`[audit] Audit logging failed for event ${eventId}:`, err?.message ?? err));
  auditQueues.set(eventId, next);
  next.finally(() => {
    if (auditQueues.get(eventId) === next) auditQueues.delete(eventId);
  });
  return next;
}

function auditEventCreated(client, eventId) {
  if (!getAuditChannelId()) return Promise.resolve();
  return queueAuditTask(eventId, async () => {
    const event = loadStore().events?.[eventId];
    if (!event) return;
    await createAuditThread(client, event);
  });
}

// lines: array of strings (without timestamp) — posted as one message.
// final: true for completion/deletion; posts the last line and forgets the mapping.
function auditLog(client, eventId, lines, { final = false, eventSnapshot = null } = {}) {
  if (!getAuditChannelId()) return Promise.resolve();
  const textLines = (Array.isArray(lines) ? lines : [lines]).filter(Boolean);
  if (textLines.length === 0) return Promise.resolve();
  return queueAuditTask(eventId, async () => {
    let thread = null;
    const mappedId = loadAuditMap()[eventId]?.thread_id ?? null;
    if (mappedId) {
      thread = await fetchAuditThread(client, mappedId);
      if (!thread) {
        console.error(`[audit] Audit thread ${mappedId} for event ${eventId} is missing; recreating it.`);
      }
    }
    if (!thread) {
      const event = eventSnapshot ?? loadStore().events?.[eventId] ?? null;
      if (!event) {
        console.error(`[audit] No audit thread and no event record for event ${eventId}; skipping.`);
        return;
      }
      thread = await createAuditThread(client, event, { late: true });
      if (!thread) return;
    }
    if (thread.archived) {
      await thread.setArchived(false, 'New audit entry').catch(() => {});
    }
    const stamp = auditTime();
    const content = textLines.map((l) => `${stamp} — ${l}`).join('\n').slice(0, 2000);
    await thread
      .send({ content, allowedMentions: { parse: [] } })
      .catch((err) => console.error(`[audit] Could not post to audit thread ${thread.id}:`, err?.message ?? err));
    if (final) removeAuditMapping(eventId);
  });
}

function describeSignupAudit(userId, displayName, before, after, sherpa) {
  const who = auditUser(userId, displayName);
  const sherpaNote = sherpa ? ' (Sherpa 📖)' : '';
  if (after === null) {
    return `➖ ${who} **left** the event (was in **${auditSlotName(before)}**)`;
  }
  if (before === null) {
    return `➕ ${who} **signed up** → **${auditSlotName(after)}**${sherpaNote}`;
  }
  if (before === after) {
    return `🔁 ${who} re-selected **${auditSlotName(after)}**`;
  }
  if (after === 'backed_out') {
    return `🚫 ${who} **left Accepted** within 1 hour of the start → moved to **Backed-out**`;
  }
  if (before === 'backed_out') {
    return `➕ ${who} **rejoined** from **Backed-out** → **${auditSlotName(after)}**${sherpaNote}`;
  }
  return `🔀 ${who} **moved** from **${auditSlotName(before)}** to **${auditSlotName(after)}**${sherpaNote}`;
}

function describeAdminAddAudit(actorId, actorName, targetId, targetName, before, after, sherpa) {
  const actor = auditUser(actorId, actorName);
  const target = auditUser(targetId, targetName);
  const sherpaNote = sherpa ? ' (Sherpa 📖)' : '';
  if (before === null) {
    return `👥 ${actor} **added** ${target} → **${auditSlotName(after)}**${sherpaNote}`;
  }
  if (before === after) {
    return `👥 ${actor} re-added ${target} to **${auditSlotName(after)}** (no change)`;
  }
  return `👥 ${actor} **moved** ${target} from **${auditSlotName(before)}** to **${auditSlotName(after)}**${sherpaNote}`;
}

function describePromotionAudit(promotedUserId, store, eventId) {
  const name = store?.signups?.[eventId]?.[promotedUserId]?.display_name ?? null;
  return `⬆️ ${auditUser(promotedUserId, name)} was **automatically promoted** from **Waitlist** to **Accepted**`;
}

function describeEventEditAudit(actorId, actorName, before, after) {
  const changes = [];
  if (before.title !== after.title) {
    changes.push(`• Title: "${truncateAuditText(before.title, 150)}" → "${truncateAuditText(after.title, 150)}"`);
  }
  if (before.start_unix !== after.start_unix || before.when_raw !== after.when_raw) {
    changes.push(`• When: <t:${before.start_unix}:F> → <t:${after.start_unix}:F>`);
  }
  if ((before.description ?? '') !== (after.description ?? '')) {
    changes.push(
      `• Description: "${truncateAuditText(before.description, 200)}" → "${truncateAuditText(after.description, 200)}"`
    );
  }
  if ((before.accepted_cap ?? 0) !== (after.accepted_cap ?? 0)) {
    const fmt = (c) => (c > 0 ? String(c) : 'No limit');
    changes.push(`• Accepted cap: ${fmt(before.accepted_cap)} → ${fmt(after.accepted_cap)}`);
  }
  const actor = auditUser(actorId, actorName);
  if (changes.length === 0) return `✏️ ${actor} saved the event details with **no changes**`;
  return [`✏️ ${actor} **edited** the event:`, ...changes].join('\n');
}

// ============================================================================
// 1-HOUR CHECK-IN DMs, WAITLIST BACKFILL CONFIRMATION & @raids OPEN-SPOT ALERTS
// ============================================================================
const CHECKIN_LEAD_MINUTES = 60;
const CHECKIN_BUTTON_PREFIX = 'checkin';

function isWithinCheckinWindow(event, nowUnix = Math.floor(Date.now() / 1000)) {
  if (!event || typeof event.start_unix !== 'number') return false;
  return event.start_unix > nowUnix && event.start_unix - nowUnix <= CHECKIN_LEAD_MINUTES * 60;
}

function buildEventMessageLink(event) {
  if (!event?.guild_id || !event?.channel_id) return null;
  return event.message_id
    ? `https://discord.com/channels/${event.guild_id}/${event.channel_id}/${event.message_id}`
    : `https://discord.com/channels/${event.guild_id}/${event.channel_id}`;
}

// targetUserId is encoded for buttons posted in the shared event thread, so only that user can use them.
// DM buttons omit it (customId `checkin:<eventId>:<in|out>`), which stays valid for DMs already sent.
function buildCheckinButtonRow(eventId, targetUserId = null) {
  const suffix = targetUserId ? `:${targetUserId}` : '';
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`${CHECKIN_BUTTON_PREFIX}:${eventId}:in${suffix}`)
      .setLabel('Opt In')
      .setEmoji('✅')
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`${CHECKIN_BUTTON_PREFIX}:${eventId}:out${suffix}`)
      .setLabel('Opt Out')
      .setEmoji('🚫')
      .setStyle(ButtonStyle.Danger)
  );
}

function buildCheckinText(event, kind = 'checkin') {
  const link = buildEventMessageLink(event);
  const linkLine = link ? `\n🔗 [Open the event](${link})` : '';
  const intro =
    kind === 'backfill'
      ? `🎉 A spot opened up and you've been **moved from the waiting list to the raid team** for **${event.title}**!`
      : kind === 'reprompt'
      ? `⏰ **Reminder:** you're signed up for **${event.title}**, which starts soon, and you haven't confirmed yet.`
      : `⏰ **Check-in:** you're signed up for **${event.title}**.`;
  return (
    `${intro}\n` +
      `📅 **When:** <t:${event.start_unix}:F> (<t:${event.start_unix}:R>)` +
      linkLine +
    `\n\nAre you still able to make it? Please **Opt In** to confirm, or **Opt Out** if you can't attend.`
  );
}

function buildCheckinDmPayload(event, kind = 'checkin') {
  return {
    content: buildCheckinText(event, kind),
    components: [buildCheckinButtonRow(event.id)],
  };
}

// Fallback prompt posted in the event's lobby thread when a user's DMs are closed.
function buildThreadCheckinPayload(event, userId, kind = 'checkin') {
  return {
    content: `<@${userId}> — your DMs are closed, so here's your check-in:\n${buildCheckinText(event, kind)}`,
    components: [buildCheckinButtonRow(event.id, userId)],
    allowedMentions: { users: [userId] },
  };
}

async function getExistingLobbyThread(client, event) {
  if (!event?.thread_id) return null;
  const thread = await client.channels.fetch(event.thread_id).catch(() => null);
  if (!thread || !thread.isThread()) return null;
  if (thread.archived) await thread.setArchived(false, 'Check-in prompt').catch(() => {});
  return thread;
}

// Try DM first; if that fails and the lobby thread exists, @mention the user there with the buttons.
// Returns 'dm' | 'thread' | 'no_thread' | 'failed'.
async function deliverCheckinPrompt(client, event, userId, kind = 'checkin') {
  try {
    const user = await client.users.fetch(userId);
    await user.send(buildCheckinDmPayload(event, kind));
    return 'dm';
  } catch (err) {
    console.error(`[checkin] Could not DM ${userId} for event ${event.id}:`, err?.message ?? err);
  }
  const thread = await getExistingLobbyThread(client, loadStore().events?.[event.id] ?? event);
  if (!thread) return 'no_thread';
  const posted = await thread.send(buildThreadCheckinPayload(event, userId, kind)).catch((err) => {
    console.error(`[checkin] Could not post thread fallback for ${userId} in event ${event.id}:`, err?.message ?? err);
    return null;
  });
  return posted ? 'thread' : 'failed';
}

// Events that start within the next hour, haven't started, and haven't had check-ins sent.
function getDueCheckinEvents(nowUnix = Math.floor(Date.now() / 1000)) {
  const store = loadStore();
  return Object.values(store.events ?? {}).filter((ev) => !ev.checkin_sent && isWithinCheckinWindow(ev, nowUnix));
}

function markCheckinSent(eventId) {
  const store = loadStore();
  if (!store.events?.[eventId]) return;
  store.events[eventId].checkin_sent = true;
  saveStore(store);
}

async function sendCheckinDmsForEvent(client, eventId) {
  const data = getEventWithDetails(eventId);
  if (!data) return { sent: [], skipped: [], failed: [] };

  const { event, signups } = data;
  const accepted = signups.filter((s) => s.status === 'accepted');
  const sent = [];
  const skipped = [];
  const failed = [];
  const fallback = [];

  for (const signup of accepted) {
    // Already confirmed via an earlier backfill DM — no need to ask again.
    if (signup.checkin_status === 'opted_in') {
      skipped.push(signup.user_id);
      continue;
    }
    const outcome = await deliverCheckinPrompt(client, event, signup.user_id, 'checkin');
    if (outcome === 'dm') sent.push(signup.user_id);
    else if (outcome === 'thread') fallback.push(signup.user_id);
    else failed.push(signup.user_id);
  }

  const nameOf = (id) => auditUser(id, loadStore().signups?.[eventId]?.[id]?.display_name ?? null);
  const lines = [
    `⏰ **Automatic:** 1-hour check-in sent by DM to ${sent.length} accepted attendee(s)` +
      (skipped.length > 0 ? ` (${skipped.length} already opted in earlier)` : '') +
      '.',
  ];
  if (fallback.length > 0) {
    lines.push(
      `🧵 DMs closed for ${fallback.map(nameOf).join(', ')} — check-in with Opt In / Opt Out buttons posted in the lobby thread instead.`
    );
  }
  if (failed.length > 0) {
    lines.push(
      `⚠️ Could not DM the check-in to ${failed.map(nameOf).join(', ')} (their DMs may be closed) and no lobby thread was available.`
    );
  }
  auditLog(client, eventId, lines);
  return { sent, skipped, failed, fallback };
}

async function processDueCheckins(client, nowUnix = Math.floor(Date.now() / 1000)) {
  const due = getDueCheckinEvents(nowUnix);
  for (const ev of due) {
    // Persist before sending so a restart can never double-send.
    markCheckinSent(ev.id);
    if (ev.start_unix - nowUnix <= AUTO_THREAD_LEAD_MINUTES * 60) markCheckinRepromptSent(ev.id);
    try {
      await sendCheckinDmsForEvent(client, ev.id);
    } catch (err) {
      console.error(`[checkin] Check-in failed for event ${ev.id}:`, err?.message ?? err);
    }
  }
  return due.map((ev) => ev.id);
}

// DM a waitlisted user who was auto-promoted into Accepted, asking them to confirm.
async function sendBackfillConfirmationDm(client, eventId, userId) {
  if (!userId) return false;
  const store = loadStore();
  const event = store.events?.[eventId];
  const signup = store.signups?.[eventId]?.[userId];
  if (!event || !signup || signup.status !== 'accepted') return false;

  const who = auditUser(userId, signup.display_name ?? null);
  const outcome = await deliverCheckinPrompt(client, event, userId, 'backfill');
  if (outcome === 'dm') {
    auditLog(
      client,
      eventId,
      `📩 Sent ${who} a DM (with Opt In / Opt Out buttons) letting them know they were moved from the waiting list to the raid team.`
    );
    return true;
  }
  if (outcome === 'thread') {
    auditLog(
      client,
      eventId,
      `🧵 Could not DM ${who} about being moved from the waiting list to the raid team (DMs closed) — @mentioned them in the lobby thread with Opt In / Opt Out buttons instead.`
    );
    return true;
  }
  auditLog(
    client,
    eventId,
    outcome === 'no_thread'
      ? `⚠️ Could not DM ${who} about being moved from the waiting list to the raid team (their DMs may be closed). The lobby thread isn't created yet, so they'll be prompted there at the 1-hour check-in if they still haven't confirmed.`
      : `⚠️ Could not DM ${who} about being moved from the waiting list to the raid team, and posting in the lobby thread failed.`
  );
  return false;
}

function markCheckinRepromptSent(eventId) {
  const store = loadStore();
  if (!store.events?.[eventId]) return;
  store.events[eventId].checkin_reprompt_sent = true;
  saveStore(store);
}

// Events starting within the next 15 minutes, not yet started, not yet re-prompted.
function getDueCheckinRepromptEvents(nowUnix = Math.floor(Date.now() / 1000)) {
  const store = loadStore();
  return Object.values(store.events ?? {}).filter(
    (ev) =>
      !ev.checkin_reprompt_sent &&
      typeof ev.start_unix === 'number' &&
      ev.start_unix > nowUnix &&
      ev.start_unix - nowUnix <= AUTO_THREAD_LEAD_MINUTES * 60
  );
}

async function sendCheckinRepromptsForEvent(client, eventId) {
  const data = getEventWithDetails(eventId);
  if (!data) return { sent: [], fallback: [], failed: [], skipped: [] };
  const { event, signups } = data;
  const accepted = signups.filter((s) => s.status === 'accepted');
  const sent = [];
  const fallback = [];
  const failed = [];
  const skipped = [];

  for (const signup of accepted) {
    if (signup.checkin_status === 'opted_in') {
      skipped.push(signup.user_id);
      continue;
    }
    const outcome = await deliverCheckinPrompt(client, event, signup.user_id, 'reprompt');
    if (outcome === 'dm') sent.push(signup.user_id);
    else if (outcome === 'thread') fallback.push(signup.user_id);
    else failed.push(signup.user_id);
  }

  const nameOf = (id) => auditUser(id, loadStore().signups?.[eventId]?.[id]?.display_name ?? null);
  const lines = [
    `⏰ **Automatic:** 15-minute check-in re-prompt sent by DM to ${sent.length} accepted attendee(s) who hadn't opted in` +
      (skipped.length > 0 ? ` (${skipped.length} already opted in)` : '') +
      '.',
  ];
  if (fallback.length > 0) {
    lines.push(
      `🧵 DMs closed for ${fallback.map(nameOf).join(', ')} — re-prompt with Opt In / Opt Out buttons posted in the lobby thread instead.`
    );
  }
  if (failed.length > 0) {
    lines.push(
      `⚠️ Could not deliver the 15-minute re-prompt to ${failed.map(nameOf).join(', ')} (DMs closed and no lobby thread available).`
    );
  }
  auditLog(client, eventId, lines);
  return { sent, fallback, failed, skipped };
}

async function processDueCheckinReprompts(client, nowUnix = Math.floor(Date.now() / 1000)) {
  const due = getDueCheckinRepromptEvents(nowUnix);
  for (const ev of due) {
    // Persist before sending so a restart can never double-send.
    markCheckinRepromptSent(ev.id);
    try {
      await sendCheckinRepromptsForEvent(client, ev.id);
    } catch (err) {
      console.error(`[checkin] Re-prompt failed for event ${ev.id}:`, err?.message ?? err);
    }
  }
  return due.map((ev) => ev.id);
}

async function resolveEventChannelAndGuild(client, event) {
  const channel = event?.channel_id ? await client.channels.fetch(event.channel_id).catch(() => null) : null;
  let guild = channel?.guild ?? null;
  if (!guild && event?.guild_id) {
    guild = client.guilds?.cache?.get(event.guild_id) ?? (await client.guilds?.fetch?.(event.guild_id).catch(() => null)) ?? null;
  }
  return { channel, guild };
}

async function refreshEventMessage(client, eventId, guild = null) {
  const data = getEventWithDetails(eventId);
  if (!data || !data.event.message_id) return;
  const channel = await client.channels.fetch(data.event.channel_id).catch(() => null);
  if (!channel?.isTextBased()) return;
  const payload = buildEventPayload(eventId, false, guild ?? channel.guild ?? null);
  if (!payload) return;
  const eventMsg = await channel.messages.fetch(data.event.message_id).catch(() => null);
  if (eventMsg) await eventMsg.edit(payload).catch(() => {});
}

// Post "@raids a place has opened up" when an Accepted spot is left empty
// (no one on the waiting list to fill it) within the last hour before start.
// Open-spot alerts are posted in the "🤝│lfg" channel. Override with LFG_CHANNEL_ID;
// if the channel can't be found, the alert falls back to the events channel.
const LFG_CHANNEL_NAME = 'lfg';

function getLfgChannelIdOverride() {
  return (process.env.LFG_CHANNEL_ID ?? '').trim() || null;
}

// Channel names look like "🤝│lfg"; compare the part after the separator, case-insensitively.
function isLfgChannelName(name) {
  const n = String(name ?? '').toLowerCase().trim();
  if (n === LFG_CHANNEL_NAME) return true;
  const tail = n.split(/[│|｜]/).pop().trim();
  return tail === LFG_CHANNEL_NAME;
}

async function findLfgChannel(client, guild) {
  const overrideId = getLfgChannelIdOverride();
  if (overrideId) {
    const ch = await client.channels.fetch(overrideId).catch(() => null);
    if (ch?.isTextBased?.()) return ch;
    console.error(`[lfg] LFG_CHANNEL_ID ${overrideId} could not be fetched as a text channel; trying channel name.`);
  }
  if (!guild?.channels) return null;
  const pick = (collection) =>
    collection?.find?.(
      (c) => isLfgChannelName(c?.name) && (c.type === ChannelType.GuildText || c.type === ChannelType.GuildAnnouncement)
    ) ?? null;
  let found = pick(guild.channels.cache);
  if (!found && guild.channels.fetch) {
    const fetched = await guild.channels.fetch().catch(() => null);
    found = pick(fetched) ?? pick(guild.channels.cache);
  }
  return found;
}

function setOpenSpotAlertState(eventId, channelId, messageId) {
  const store = loadStore();
  const ev = store.events?.[eventId];
  if (!ev) return;
  ev.open_spot_alert_active = true;
  ev.open_spot_alert_channel_id = channelId;
  ev.open_spot_alert_message_id = messageId ?? null;
  saveStore(store);
}

function pluralSpots(n) {
  return `${n} open spot${n === 1 ? '' : 's'}`;
}

// Resolve the tag chosen at event creation into mention text + allowedMentions.
async function resolveEventTagMention(guild, event) {
  // Legacy events saved before tag_option existed fall back to @raids (the previous behaviour).
  const tagKey =
    event.tag_option === undefined || event.tag_option === null
      ? 'raids'
      : event.tag_option === 'raids' || event.tag_option === 'dungeons'
      ? event.tag_option
      : null;
  let role = null;
  if (tagKey) {
    role = findTagRole(guild, tagKey);
    if (!role && guild?.roles?.fetch) {
      await guild.roles.fetch().catch(() => null);
      role = findTagRole(guild, tagKey);
    }
  }
  return {
    tagKey,
    mentionText: tagKey ? (role ? `<@&${role.id}>` : `@${tagKey}`) : null,
    allowedMentions: role ? { roles: [role.id] } : { parse: [] },
  };
}

function buildLfgOpenContent(event, acceptedCount, mentionText, { hourly = false } = {}) {
  const cap = event.accepted_cap;
  const open = Math.max(0, cap - acceptedCount);
  const link = buildEventMessageLink(event);
  const ping = mentionText ? `${mentionText} ` : '';
  let body;
  if (hourly) {
    body =
      `📣 ${ping}**${event.title}** starts at <t:${event.start_unix}:t> (<t:${event.start_unix}:f>), ` +
      `there ${open === 1 ? 'is' : 'are'} ${pluralSpots(open)} — Need ${open} to fill!`;
  } else {
    body =
      `📣 ${ping}**${event.title}** — Need ${open} to fill (${acceptedCount}/${cap} Accepted). ` +
      `Starts <t:${event.start_unix}:t> (<t:${event.start_unix}:f>).`;
  }
  return body + (link ? `\n🔗 [Open the event to sign up](${link})` : '');
}

function buildLfgFullContent(event, acceptedCount) {
  const link = buildEventMessageLink(event);
  return (
    `✅ **${event.title}** is now full (${acceptedCount}/${event.accepted_cap} Accepted).` +
    (link ? `\n🔗 [Open the event](${link})` : '')
  );
}

// Find the single tracked LFG message for this event. Returns { channel, message } or null if none/gone.
async function fetchTrackedLfgMessage(client, event) {
  if (!event.open_spot_alert_channel_id || !event.open_spot_alert_message_id) return null;
  const channel = await client.channels.fetch(event.open_spot_alert_channel_id).catch(() => null);
  if (!channel?.isTextBased()) return null;
  const message = await channel.messages.fetch(event.open_spot_alert_message_id).catch(() => null);
  if (!message || typeof message.edit !== 'function') return null;
  return { channel, message };
}

const lfgSyncQueues = new Map();

// Keep ONE LFG message per event, edited in place.
// mode:
//   'dropout' — a spot opened (caller already checked the 1-hour window, no waitlist, under capacity): create or edit to "Need X to fill".
//   'hourly'  — 1-hour mark: create (or edit) if under capacity.
//   'sync'    — any other signup change: only edit an existing tracked message.
async function syncLfgPost(client, eventId, { mode = 'sync', guild = null } = {}) {
  const prev = lfgSyncQueues.get(eventId) ?? Promise.resolve();
  const task = prev.catch(() => {}).then(() => syncLfgPostNow(client, eventId, { mode, guild }));
  lfgSyncQueues.set(eventId, task);
  task.finally(() => {
    if (lfgSyncQueues.get(eventId) === task) lfgSyncQueues.delete(eventId);
  });
  return task;
}

async function syncLfgPostNow(client, eventId, { mode, guild }) {
  const data = getEventWithDetails(eventId);
  if (!data) return false;
  const { event, signups } = data;
  if (!(event.accepted_cap > 0)) return false;

  const acceptedCount = signups.filter((s) => s.status === 'accepted').length;
  const isFull = acceptedCount >= event.accepted_cap;
  const hasTracked = Boolean(event.open_spot_alert_channel_id && event.open_spot_alert_message_id);
  const canCreate = mode === 'dropout' || mode === 'hourly';

  if (!hasTracked && !canCreate) return false;
  if (!hasTracked && isFull) return false;
  if (!hasTracked && mode === 'dropout' && !isWithinCheckinWindow(event)) return false;
  if (!hasTracked && mode === 'hourly' && !(event.start_unix > Math.floor(Date.now() / 1000))) return false;

  const resolved = await resolveEventChannelAndGuild(client, event);
  guild = guild ?? resolved.guild;

  const tracked = hasTracked ? await fetchTrackedLfgMessage(client, event) : null;

  if (tracked) {
    const payload = isFull
      ? { content: buildLfgFullContent(event, acceptedCount), allowedMentions: { parse: [] } }
      : {
          content: buildLfgOpenContent(event, acceptedCount, (await resolveEventTagMention(guild, event)).mentionText),
          allowedMentions: { parse: [] }, // edits never re-ping
        };
    const edited = await tracked.message.edit(payload).catch((err) => {
      console.error(`[lfg] Could not edit LFG post for event ${eventId}:`, err?.message ?? err);
      return null;
    });
    if (edited) {
      auditLog(
        client,
        eventId,
        isFull
          ? `✅ **Automatic:** updated the LFG post in <#${tracked.channel.id}> — **${escapeMarkdownLinkText(event.title)}** is now full (${acceptedCount}/${event.accepted_cap} Accepted).`
          : `📣 **Automatic:** updated the LFG post in <#${tracked.channel.id}> — Need ${event.accepted_cap - acceptedCount} to fill (${acceptedCount}/${event.accepted_cap} Accepted).`
      );
      return true;
    }
    // Edit failed but the message still exists: don't create a duplicate.
    const stillThere = await tracked.channel.messages.fetch(event.open_spot_alert_message_id).catch(() => null);
    if (stillThere) return false;
  }

  // No tracked message, or the tracked one was deleted.
  // Only create a new post when a spot is being advertised (dropout / hourly) or when recovering a deleted
  // post while the event is still short. A deleted post for a full event is simply forgotten.
  if (isFull) {
    if (hasTracked) {
      const store = loadStore();
      if (store.events?.[eventId]) {
        store.events[eventId].open_spot_alert_active = false;
        saveStore(store);
      }
    }
    return false;
  }
  if (!canCreate && !hasTracked) return false;
  if (!isWithinCheckinWindow(event) && mode !== 'hourly') return false;

  const lfgChannel = await findLfgChannel(client, guild);
  const useFallback = !lfgChannel;
  const channel = lfgChannel ?? resolved.channel;
  if (!channel?.isTextBased()) return false;

  const tag = await resolveEventTagMention(guild, event);
  const posted = await channel
    .send({
      content: buildLfgOpenContent(event, acceptedCount, tag.mentionText, { hourly: mode === 'hourly' }),
      allowedMentions: tag.allowedMentions,
    })
    .catch((err) => {
      console.error(`[lfg] Could not post LFG message for event ${eventId}:`, err?.message ?? err);
      return null;
    });
  if (!posted) return false;

  setOpenSpotAlertState(eventId, channel.id, posted.id);
  const open = event.accepted_cap - acceptedCount;
  const lines = [
    `📣 **Automatic:** ${hasTracked ? 'the previous LFG post was missing, so posted a new one' : 'posted an LFG message'} in <#${channel.id}>` +
      ` (${tag.tagKey ? `@${tag.tagKey} ping` : 'no ping'}) — Need ${open} to fill (${acceptedCount}/${event.accepted_cap} Accepted)` +
      (mode === 'hourly' ? ', 1 hour before start.' : '.'),
  ];
  if (useFallback) {
    lines.push(`⚠️ The 🤝│lfg channel could not be found, so the LFG post was placed in the events channel <#${event.channel_id}> instead.`);
  }
  auditLog(client, eventId, lines);
  if (useFallback && channel.id === event.channel_id) {
    await refreshCreateEventPromptAtBottom(client, event.channel_id, guild);
  }
  return true;
}

// Backwards-compatible wrappers for earlier call sites/tests.
async function postOpenSpotAlert(client, eventId, guild = null) {
  return syncLfgPost(client, eventId, { mode: 'dropout', guild });
}

async function maybePostOpenSpotFilledFollowUp(client, eventId, guild = null) {
  return syncLfgPost(client, eventId, { mode: 'sync', guild });
}

function markLfgHourChecked(eventId) {
  const store = loadStore();
  if (!store.events?.[eventId]) return;
  store.events[eventId].lfg_hour_checked = true;
  saveStore(store);
}

// At the 1-hour mark, advertise events with a capacity that aren't full yet.
async function processDueLfgHourPosts(client, nowUnix = Math.floor(Date.now() / 1000)) {
  const due = Object.values(loadStore().events ?? {}).filter(
    (ev) =>
      !ev.lfg_hour_checked &&
      typeof ev.start_unix === 'number' &&
      ev.start_unix > nowUnix &&
      ev.start_unix - nowUnix <= CHECKIN_LEAD_MINUTES * 60
  );
  for (const ev of due) {
    // Persist before posting so restarts never double-post.
    markLfgHourChecked(ev.id);
    try {
      const data = getEventWithDetails(ev.id);
      if (!data || !(data.event.accepted_cap > 0)) continue;
      const acceptedCount = data.signups.filter((s) => s.status === 'accepted').length;
      if (acceptedCount >= data.event.accepted_cap) continue;
      await syncLfgPost(client, ev.id, { mode: 'hourly' });
    } catch (err) {
      console.error(`[lfg] 1-hour LFG post failed for event ${ev.id}:`, err?.message ?? err);
    }
  }
  return due.map((ev) => ev.id);
}

// Called after an Accepted attendee drops out (leave, fillers, removal, or DM Opt Out).
// promotedUserId: the waitlisted user auto-promoted into the freed spot, if any.
async function handleAcceptedDropout(client, eventId, { promotedUserId = null, guild = null } = {}) {
  if (promotedUserId) {
    await sendBackfillConfirmationDm(client, eventId, promotedUserId);
    // Accepted count is unchanged by a backfill, but keep an existing LFG post in sync.
    await syncLfgPost(client, eventId, { mode: 'sync', guild });
    return { backfillDmTo: promotedUserId, openSpotPosted: false };
  }

  const event = loadStore().events?.[eventId];
  if (!event || !isWithinCheckinWindow(event)) {
    if (event) await syncLfgPost(client, eventId, { mode: 'sync', guild });
    return { backfillDmTo: null, openSpotPosted: false };
  }

  // Only alert if Accepted is actually short (e.g. not if the cap was raised meanwhile).
  if (event.accepted_cap > 0) {
    const acceptedCount = Object.values(loadStore().signups?.[eventId] ?? {}).filter(
      (s) => s.status === 'accepted'
    ).length;
    if (acceptedCount >= event.accepted_cap) {
      await syncLfgPost(client, eventId, { mode: 'sync', guild });
      return { backfillDmTo: null, openSpotPosted: false };
    }
  }

  const openSpotPosted = await syncLfgPost(client, eventId, { mode: 'dropout', guild });
  return { backfillDmTo: null, openSpotPosted };
}

// DM "Opt In" / "Opt Out" buttons (check-in and backfill confirmations). These clicks
// arrive from DMs, where interaction.guild is null, so the guild is resolved from the event.
async function handleCheckinButtonInteraction(interaction, discordClient = client) {
  const [, eventId, choice, targetUserId] = interaction.customId.split(':');
  const userId = interaction.user.id;

  // Buttons posted in the shared lobby thread carry the target user; only they may use them.
  if (targetUserId && targetUserId !== userId) {
    await interaction
      .reply({ content: `This check-in is for <@${targetUserId}> only.`, flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } })
      .catch(() => {});
    return { ok: false, reason: 'not_target' };
  }
  const viaThread = Boolean(targetUserId) || Boolean(interaction.guild);
  const via = viaThread ? 'in the lobby thread' : 'via DM check-in';

  const respond = async (content) => {
    await interaction.update({ content, components: [] }).catch(async () => {
      await interaction.reply({ content }).catch(() => {});
    });
  };

  const store = loadStore();
  const event = store.events?.[eventId];
  if (!event) {
    await respond('This event no longer exists.');
    return { ok: false, reason: 'missing_event' };
  }

  const signup = store.signups?.[eventId]?.[userId] ?? null;
  if (!signup || signup.status !== 'accepted') {
    await respond(`You're no longer in **Accepted** for **${event.title}**, so this check-in no longer applies.`);
    return { ok: false, reason: 'not_accepted' };
  }

  const who = auditUser(userId, signup.display_name ?? interaction.user.globalName ?? null);

  if (choice === 'in') {
    signup.checkin_status = 'opted_in';
    signup.checkin_responded_at = Math.floor(Date.now() / 1000);
    saveStore(store);
    auditLog(discordClient, eventId, `✅ ${who} **opted in** ${via} for **${escapeMarkdownLinkText(event.title)}**.`);
    await respond(`✅ Thanks! You're confirmed (**Opted In**) for **${event.title}** — <t:${event.start_unix}:F>.`);
    return { ok: true, choice: 'in' };
  }

  if (choice !== 'out') {
    await respond('Unknown check-in action.');
    return { ok: false, reason: 'unknown_choice' };
  }

  // Opt Out: always move to Backed-out.
  signup.status = 'backed_out';
  signup.is_sherpa = 0;
  signup.moved_from_accepted = false;
  signup.checkin_status = 'opted_out';
  signup.checkin_responded_at = Math.floor(Date.now() / 1000);
  const promotedUserId = promoteNextWaitlist(store, eventId);
  saveStore(store);

  const lines = [`🚫 ${who} **opted out** ${via} → moved to **Backed-out**.`];
  if (promotedUserId) lines.push(describePromotionAudit(promotedUserId, loadStore(), eventId));
  auditLog(discordClient, eventId, lines);

  const { guild } = await resolveEventChannelAndGuild(discordClient, event);
  // Acknowledge the DM click promptly (Discord requires a response within 3 seconds).
  await respond(
    `🚫 You've opted out of **${event.title}** and were moved to **Backed-out**. Thanks for letting us know!`
  );

  await refreshEventMessage(discordClient, eventId, guild);
  await syncEventThread(discordClient, eventId);

  const followUp = await handleAcceptedDropout(discordClient, eventId, { promotedUserId, guild });
  return { ok: true, choice: 'out', promotedUserId, ...followUp };
}

// ============================================================================
// 5. DISCORD CLIENT & INTERACTION HANDLERS
// ============================================================================
const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages],
});

client.on('error', (err) => {
  console.error('Discord client error:', err);
});

client.on(Events.MessageCreate, async (message) => {
  if (!message.guild || !message.channel?.isTextBased()) return;
  if (message.author?.id === client.user?.id) return;
  if (!isKnownEventChannel(message.channel.id)) return;

  await refreshCreateEventPromptAtBottom(client, message.channel.id, message.guild);
});

client.once(Events.ClientReady, async (readyClient) => {
  console.log(`Logged in as ${readyClient.user.tag}`);
  pruneAuditMap();

  // Persist channels discovered from older stores and EVENTS_CHANNEL_ID.
  try {
    const saved = fs.existsSync(DB_FILE) ? JSON.parse(fs.readFileSync(DB_FILE, 'utf8')) : loadStore();
    const previous = JSON.stringify(saved.event_channels);
    normalizeEventChannels(saved);
    if (previous !== JSON.stringify(saved.event_channels)) saveStore(saved);
  } catch (err) {
    console.error('Failed to persist event channels:', err?.message ?? err);
  }
  const activeChannels = getKnownEventChannelIds();
  for (const chId of activeChannels) {
    await reorderChannelEventsDescending(client, chId);
  }

  setInterval(async () => {
    const nowUnix = Math.floor(Date.now() / 1000);
    // 1 hour before start: create the lobby thread first, then send the 1-hour check-in DMs.
    try {
      await processDueLobbyThreads(client, nowUnix);
    } catch (err) {
      console.error('[lobby] Lobby thread scheduler failed:', err?.message ?? err);
    }

    try {
      await processDueLfgHourPosts(client, nowUnix);
    } catch (err) {
      console.error('[lfg] 1-hour LFG scheduler failed:', err?.message ?? err);
    }

    try {
      await processDueCheckins(client, nowUnix);
    } catch (err) {
      console.error('[checkin] Check-in scheduler failed:', err?.message ?? err);
    }

    const dueEvents = getDueEvents(nowUnix);

    for (const ev of dueEvents) {
      markEventReminded(ev.id);
      await createThreadAndNotifyAt15Min(client, ev.id);
      const lobbyThreadId = loadStore().events?.[ev.id]?.thread_id ?? null;
      auditLog(
        client,
        ev.id,
        `⏰ **Automatic:** 15-minute reminder posted${lobbyThreadId ? ` (lobby thread <#${lobbyThreadId}>)` : ''}.`
      );
    }

    // 15 minutes before start: re-prompt accepted attendees who haven't opted in.
    try {
      await processDueCheckinReprompts(client, nowUnix);
    } catch (err) {
      console.error('[checkin] Re-prompt scheduler failed:', err?.message ?? err);
    }
  }, 30_000);
});

client.on(Events.InteractionCreate, async (interaction) => {
  // Check-in / backfill confirmation buttons (usually clicked in a DM, where interaction.guild is null)
  if (interaction.isButton() && interaction.customId.startsWith(`${CHECKIN_BUTTON_PREFIX}:`)) {
    await handleCheckinButtonInteraction(interaction, client);
    return;
  }

  // /event -> opens details modal
  if (interaction.isChatInputCommand() && interaction.commandName === 'event') {
    await interaction.showModal(buildEventDetailsModal());
    return;
  }

  // Quick "Create Event" button at bottom of events channel -> opens details modal
  if (interaction.isButton() && interaction.customId === CREATE_EVENT_BUTTON_ID) {
    await interaction.showModal(buildEventDetailsModal());
    return;
  }

  // Modal submissions (create, draft edit, appearance/image, or live event edit)
  if (interaction.isModalSubmit() && interaction.customId.startsWith('event_modal:')) {
    const [, mode, targetId] = interaction.customId.split(':');

    if (mode === 'live_edit') {
      const data = getEventWithDetails(targetId);
      if (!data) {
        await interaction.reply({ content: 'This event no longer exists.', flags: MessageFlags.Ephemeral });
        return;
      }

      if (!canManageEvent(interaction, data.event)) {
        await interaction.reply({
          content: 'Only the **event host** or an **Admin** can edit this event.',
          flags: MessageFlags.Ephemeral,
        });
        return;
      }

      const title = interaction.fields.getTextInputValue('title').trim();
      const whenRaw = interaction.fields.getTextInputValue('when').trim();
      const description =
        interaction.fields.getTextInputValue('description').trim() || 'Click a button below to RSVP.';
      const capRaw = interaction.fields.getTextInputValue('cap').trim();

      const startUnix = parseNaturalStartTime(whenRaw, DEFAULT_TIMEZONE);
      if (!startUnix) {
        await interaction.reply({
          content: `Could not understand **"${whenRaw}"**. Try phrases like \`Tomorrow at 6pm\`, \`Friday 8:30pm\`, or \`in 2 hours\`.`,
          flags: MessageFlags.Ephemeral,
        });
        return;
      }

      const acceptedCap = capRaw ? Math.max(0, Math.min(100, parseInt(capRaw, 10) || 0)) : 0;

      const beforeEdit = { ...data.event };
      updatePublishedEvent(targetId, {
        title,
        when_raw: whenRaw,
        start_unix: startUnix,
        description,
        accepted_cap: acceptedCap,
      });
      auditLog(
        client,
        targetId,
        describeEventEditAudit(interaction.user.id, getActorDisplayName(interaction), beforeEdit, {
          title,
          when_raw: whenRaw,
          start_unix: startUnix,
          description,
          accepted_cap: acceptedCap,
        })
      );

      await reorderChannelEventsDescending(client, data.event.channel_id, interaction.guild);

      await interaction.reply({ content: '✅ Event updated and reordered!', flags: MessageFlags.Ephemeral });
      return;
    }

    if (mode === 'appearance') {
      const draft = pendingDrafts.get(targetId);
      if (!draft || draft.hostId !== interaction.user.id) {
        await interaction.reply({ content: 'This draft expired.', flags: MessageFlags.Ephemeral });
        return;
      }

      const uploadedFiles = interaction.fields.getUploadedFiles?.('image_file');
      const uploadedAttachment = uploadedFiles?.first?.() ?? null;

      if (uploadedAttachment && !isImageAttachment(uploadedAttachment)) {
        await interaction.reply({
          content: 'Please upload a valid image file (PNG, JPG, GIF, or WebP).',
          flags: MessageFlags.Ephemeral,
        });
        return;
      }

      const rawImage = interaction.fields.getTextInputValue('image_url').trim();

      if (!uploadedAttachment && rawImage && !isValidImageUrl(rawImage)) {
        await interaction.reply({
          content: 'Please enter a valid `http://` or `https://` image URL, or upload an image file.',
          flags: MessageFlags.Ephemeral,
        });
        return;
      }

      if (uploadedAttachment?.url) {
        draft.imageUrl = uploadedAttachment.url;
      } else {
        draft.imageUrl = rawImage || null;
      }

      await interaction.update(buildDraftCustomizerPayload(draft.draftId, draft, interaction.guild));
      return;
    }

    // Create or Draft Edit Details modal
    const title = interaction.fields.getTextInputValue('title').trim();
    const whenRaw = interaction.fields.getTextInputValue('when').trim();
    const description =
      interaction.fields.getTextInputValue('description').trim() || 'Click a button below to RSVP.';
    const capRaw = interaction.fields.getTextInputValue('cap').trim();

    const existingDraft = mode === 'edit' ? pendingDrafts.get(targetId) : null;
    const timeZone = existingDraft?.timeZone ?? DEFAULT_TIMEZONE;

    const startUnix = parseNaturalStartTime(whenRaw, timeZone);
    if (!startUnix) {
      await interaction.reply({
        content: `Could not understand **"${whenRaw}"**. Try phrases like \`Tomorrow at 6pm\`, \`Friday 8:30pm\`, \`in 2 hours\`, or \`2026-11-25 20:00\`.`,
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const acceptedCap = capRaw ? Math.max(0, Math.min(100, parseInt(capRaw, 10) || 0)) : 0;

    if (existingDraft && existingDraft.hostId === interaction.user.id) {
      existingDraft.title = title;
      existingDraft.whenRaw = whenRaw;
      existingDraft.startUnix = startUnix;
      existingDraft.description = description;
      existingDraft.acceptedCap = acceptedCap;

      await interaction.update(
        buildDraftCustomizerPayload(existingDraft.draftId, existingDraft, interaction.guild)
      );
      return;
    }

    const draftId = crypto.randomUUID().slice(0, 8);
    const draft = {
      draftId,
      guildId: interaction.guildId,
      channelId: interaction.channelId,
      hostId: interaction.user.id,
      title,
      whenRaw,
      startUnix,
      timeZone,
      description,
      acceptedCap,
      tagOption: 'none',
      colorHex: '5865F2',
      imageUrl: null,
    };

    pendingDrafts.set(draftId, draft);
    await interaction.reply({
      ...buildDraftCustomizerPayload(draftId, draft, interaction.guild),
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  // Attendee Manager Select Menus (Slot choice & Server User picker)
  if (interaction.isStringSelectMenu() && interaction.customId.startsWith('attendees:')) {
    const [, eventId, control] = interaction.customId.split(':');
    const data = getEventWithDetails(eventId);

    if (!data) {
      await interaction.reply({ content: 'This event no longer exists.', flags: MessageFlags.Ephemeral });
      return;
    }

    if (!canManageAttendees(interaction, data.event)) {
      await interaction.reply({
        content: 'Only **Sherpas**, **Admins**, or the **event host** can manage attendees.',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    if (control === 'slot') {
      const rawChoice = interaction.values[0];
      const chosenSlot =
        rawChoice === 'fillers' ? 'fillers' : rawChoice === 'remove' ? 'remove' : 'accepted';
      pendingAttendeeAdds.set(`${eventId}:${interaction.user.id}`, chosenSlot);
      await interaction.update(buildAttendeeManagerPayload(eventId, data.event.title, chosenSlot));
    }
    return;
  }

  if (interaction.isUserSelectMenu() && interaction.customId.startsWith('attendees:')) {
    const [, eventId, control] = interaction.customId.split(':');
    if (control !== 'add_user') return;

    const data = getEventWithDetails(eventId);
    if (!data) {
      await interaction.reply({ content: 'This event no longer exists.', flags: MessageFlags.Ephemeral });
      return;
    }

    if (!canManageAttendees(interaction, data.event)) {
      await interaction.reply({
        content: 'Only **Sherpas**, **Admins**, or the **event host** can manage attendees.',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const targetUserId = interaction.values[0];
    const targetMember =
      interaction.guild?.members?.cache.get(targetUserId) ??
      (await interaction.guild?.members?.fetch(targetUserId).catch(() => null));
    const targetUser = interaction.users?.get(targetUserId) ?? targetMember?.user ?? null;
    const targetDisplayName = getActorDisplayName(targetMember, targetUser);
    const targetHasSherpaRole = memberHasSherpaRole(targetMember);

    const stateKey = `${eventId}:${interaction.user.id}`;
    const selectedSlot = pendingAttendeeAdds.get(stateKey) ?? 'accepted';

    const beforeTarget = data.signups.find((s) => s.user_id === targetUserId) ?? null;
    const res =
      selectedSlot === 'remove'
        ? adminRemoveUser(eventId, targetUserId)
        : adminAddUserToSlot(
            eventId,
            targetUserId,
            selectedSlot,
            targetHasSherpaRole,
            targetDisplayName
          );
    if (res.ok && !res.unchanged) {
      const actorName = getActorDisplayName(interaction);
      const targetName = targetDisplayName || beforeTarget?.display_name || null;
      const auditLines = [];
      if (selectedSlot === 'remove') {
        auditLines.push(
          `👥 ${auditUser(interaction.user.id, actorName)} **removed** ${auditUser(targetUserId, targetName)} from **${auditSlotName(res.previousStatus)}** (Manage Attendees)`
        );
      } else {
        auditLines.push(
          `${describeAdminAddAudit(
            interaction.user.id,
            actorName,
            targetUserId,
            targetName,
            res.previousStatus ?? null,
            res.newStatus,
            res.isSherpa
          )} (Manage Attendees)`
        );
      }
      if (res.promotedUserId) auditLines.push(describePromotionAudit(res.promotedUserId, loadStore(), eventId));
      auditLog(client, eventId, auditLines);
    }
    if (!res.ok) {
      await interaction.reply({ content: res.message, flags: MessageFlags.Ephemeral });
      return;
    }

    const updatedPayload = buildEventPayload(eventId, false, interaction.guild);
    const channel = await client.channels.fetch(data.event.channel_id).catch(() => null);
    if (channel?.isTextBased() && data.event.message_id && updatedPayload) {
      const eventMsg = await channel.messages.fetch(data.event.message_id).catch(() => null);
      if (eventMsg) await eventMsg.edit(updatedPayload).catch(() => {});
    }

    await syncEventThread(client, eventId);

    if (res.vacatedAccepted) {
      await handleAcceptedDropout(client, eventId, { promotedUserId: res.promotedUserId, guild: interaction.guild });
    } else if (res.ok && !res.unchanged) {
      await maybePostOpenSpotFilledFollowUp(client, eventId, interaction.guild);
    }

    const refreshed = buildAttendeeManagerPayload(eventId, data.event.title, selectedSlot);
    await interaction.update({
      ...refreshed,
      content: `${res.message}\n\n${refreshed.content}`,
    });
    return;
  }

  // Draft Select Menus (Color Preset, Publish Tag)
  if (interaction.isStringSelectMenu() && interaction.customId.startsWith('draft:')) {
    const [, draftId, control] = interaction.customId.split(':');
    const draft = pendingDrafts.get(draftId);

    if (!draft || draft.hostId !== interaction.user.id) {
      await interaction.reply({
        content: 'This draft expired or belongs to another user.',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    if (control === 'color_preset') {
      draft.colorHex = interaction.values[0] ?? '5865F2';
      await interaction.update(buildDraftCustomizerPayload(draftId, draft, interaction.guild));
    } else if (control === 'tag_option') {
      draft.tagOption = interaction.values[0] ?? 'none';
      await interaction.update(buildDraftCustomizerPayload(draftId, draft, interaction.guild));
    }
    return;
  }

  // Draft Customizer Buttons
  if (interaction.isButton() && interaction.customId.startsWith('draft:')) {
    const [, draftId, action] = interaction.customId.split(':');
    const draft = pendingDrafts.get(draftId);

    if (!draft || draft.hostId !== interaction.user.id) {
      await interaction.reply({
        content: 'This draft expired or belongs to another user.',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    if (action === 'edit_details') {
      await interaction.showModal(buildEventDetailsModal(draft));
      return;
    }

    if (action === 'appearance') {
      await interaction.showModal(buildAppearanceModal(draft));
      return;
    }

    if (action === 'cancel') {
      pendingDrafts.delete(draftId);
      await interaction.update({
        content: 'Draft cancelled.',
        embeds: [],
        components: [],
      });
      return;
    }

    if (action === 'publish') {
      pendingDrafts.delete(draftId);

      const channel = await client.channels.fetch(draft.channelId).catch(() => null);
      if (!channel || !channel.isTextBased()) {
        await interaction.update({
          content: 'Could not post to that channel.',
          embeds: [],
          components: [],
        });
        return;
      }

      const eventId = crypto.randomUUID().slice(0, 8);
      createEvent({
        id: eventId,
        guild_id: draft.guildId,
        channel_id: draft.channelId,
        host_id: draft.hostId,
        title: draft.title,
        when_raw: draft.whenRaw,
        description: draft.description,
        start_unix: draft.startUnix,
        accepted_cap: draft.acceptedCap,
        tag_option: draft.tagOption,
        color_hex: draft.colorHex,
        image_url: draft.imageUrl,
        created_at: Math.floor(Date.now() / 1000),
      });

      auditEventCreated(client, eventId);

      await reorderChannelEventsDescending(client, draft.channelId, interaction.guild, eventId);

      await interaction.update({
        content: `✅ Published **${draft.title}**!`,
        embeds: [],
        components: [],
      });
      return;
    }
  }

  // Published Event Management Buttons (Manage Attendees — Sherpas/Admins/Host; Edit / Delete — Host or @admin only)
  if (interaction.isButton() && interaction.customId.startsWith('manage:')) {
    const [, eventId, action] = interaction.customId.split(':');
    const data = getEventWithDetails(eventId);

    if (!data) {
      await interaction.reply({ content: 'This event no longer exists.', flags: MessageFlags.Ephemeral });
      return;
    }

    if (action === 'attendees') {
      if (!canManageAttendees(interaction, data.event)) {
        await interaction.reply({
          content: 'Only **Sherpas**, **Admins**, or the **event host** can manage attendees.',
          flags: MessageFlags.Ephemeral,
        });
        return;
      }

      const stateKey = `${eventId}:${interaction.user.id}`;
      const currentSlot = pendingAttendeeAdds.get(stateKey) ?? 'accepted';
      pendingAttendeeAdds.set(stateKey, currentSlot);

      await interaction.reply({
        ...buildAttendeeManagerPayload(eventId, data.event.title, currentSlot),
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    if (!canManageEvent(interaction, data.event)) {
      await interaction.reply({
        content: 'Only the **event host** or an **Admin** can edit or delete this event.',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    if (action === 'edit') {
      await interaction.showModal(buildPublishedEditModal(data.event));
      return;
    }

    if (action === 'complete') {
      const confirmRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`manage:${eventId}:confirm_complete`)
          .setLabel('Yes, Mark Complete & Archive')
          .setEmoji('✅')
          .setStyle(ButtonStyle.Success),
        new ButtonBuilder()
          .setCustomId(`manage:${eventId}:cancel_complete`)
          .setLabel('Cancel')
          .setStyle(ButtonStyle.Secondary)
      );

      await interaction.reply({
        content: `Mark **${data.event.title}** as **complete**? This will save it to \`${ARCHIVE_FILE}\`, archive & lock any lobby thread, and remove the active card from the channel.`,
        components: [confirmRow],
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    if (action === 'cancel_complete') {
      await interaction.update({
        content: `Completion cancelled — **${data.event.title}** remains active.`,
        components: [],
      });
      return;
    }

    if (action === 'confirm_complete') {
      const beforeArchive = getEventWithDetails(eventId);
      const archived = archiveEventRecord(eventId, interaction.user.id);
      if (!archived) {
        await interaction.update({
          content: 'This event no longer exists or was already archived.',
          components: [],
        });
        return;
      }

      const channel = await client.channels.fetch(archived.channel_id).catch(() => null);

      if (archived.thread_id && channel) {
        const thread =
          channel.threads?.cache.get(archived.thread_id) ??
          (await client.channels.fetch(archived.thread_id).catch(() => null));
        if (thread?.isThread()) {
          await thread
            .send(`📦 **${archived.title}** has been marked as **Complete** and auto-archived.`)
            .catch(() => {});
          await thread.setArchived(true, 'Event marked as complete').catch(() => {});
          await thread.setLocked(true, 'Event marked as complete').catch(() => {});
        }
      }

      if (archived.message_id && channel?.isTextBased()) {
        const eventMsg = await channel.messages.fetch(archived.message_id).catch(() => null);
        if (eventMsg) {
          await eventMsg.delete().catch(() => {});
        }
      }

      {
        const finalSignups = beforeArchive?.signups ?? [];
        const count = (st) => finalSignups.filter((x) => x.status === st).length;
        auditLog(
          client,
          eventId,
          `🏁 **Event completed and archived** by ${auditUser(interaction.user.id, getActorDisplayName(interaction))}. Final sign-ups: Accepted ${count('accepted')}, Fillers ${count('fillers')}, Waitlist ${count('waitlist')}, Backed-out ${count('backed_out')}. This audit thread stays open for reference.`,
          { final: true, eventSnapshot: archived }
        );
      }

      await reorderChannelEventsDescending(client, archived.channel_id, interaction.guild);

      await interaction.update({
        content: `✅ Marked **${archived.title}** as **Complete** and auto-archived it.`,
        components: [],
      });
      return;
    }

    if (action === 'delete') {
      const confirmRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`manage:${eventId}:confirm_delete`)
          .setLabel('Yes, Delete Event')
          .setEmoji('🗑️')
          .setStyle(ButtonStyle.Danger),
        new ButtonBuilder()
          .setCustomId(`manage:${eventId}:cancel_delete`)
          .setLabel('Cancel')
          .setStyle(ButtonStyle.Secondary)
      );

      await interaction.reply({
        content: `Are you sure you want to delete **${data.event.title}**? This will remove the event and any lobby thread.`,
        components: [confirmRow],
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    if (action === 'cancel_delete') {
      await interaction.update({
        content: `Deletion cancelled — **${data.event.title}** was kept.`,
        components: [],
      });
      return;
    }

    if (action === 'confirm_delete') {
      const beforeDelete = getEventWithDetails(eventId);
      const removed = deleteEventRecord(eventId);
      if (removed) {
        auditLog(
          client,
          eventId,
          `🗑️ **Event deleted** by ${auditUser(interaction.user.id, getActorDisplayName(interaction))} (${beforeDelete?.signups?.length ?? 0} sign-up(s) removed with it). This audit thread stays open for reference.`,
          { final: true, eventSnapshot: removed }
        );
      }
      const channel = await client.channels.fetch(removed.channel_id).catch(() => null);

      if (removed.thread_id && channel) {
        const thread =
          channel.threads?.cache.get(removed.thread_id) ??
          (await client.channels.fetch(removed.thread_id).catch(() => null));
        if (thread?.isThread()) {
          await thread.delete('Event deleted').catch(() => {});
        }
      }

      if (removed.message_id && channel?.isTextBased()) {
        const eventMsg = await channel.messages.fetch(removed.message_id).catch(() => null);
        if (eventMsg) {
          await eventMsg.delete().catch(() => {});
        }
      }

      await refreshCreateEventPromptAtBottom(client, removed.channel_id, interaction.guild);

      await interaction.update({
        content: `🗑️ Deleted **${removed.title}**.`,
        components: [],
      });
      return;
    }
  }

  // /event-clear (Admin only)
  if (interaction.isChatInputCommand() && interaction.commandName === 'event-clear') {
    if (!interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
      await interaction.reply({
        content: 'Only an **Administrator** can run this command.',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const eventId = interaction.options.getString('event_id', true).trim();
    const targetUser = interaction.options.getUser('user', true);

    const data = getEventWithDetails(eventId);
    if (!data) {
      await interaction.reply({
        content: `No event found with ID \`${eventId}\`.`,
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const clearTargetBefore = data.signups.find((s) => s.user_id === targetUser.id) ?? null;
    const res = adminRemoveUser(eventId, targetUser.id);
    if (res.ok) {
      const clearLines = [
        `🧹 ${auditUser(interaction.user.id, getActorDisplayName(interaction))} **cleared** ${auditUser(targetUser.id, targetUser.globalName ?? clearTargetBefore?.display_name ?? null)} from **${auditSlotName(res.previousStatus)}** (/event-clear)`,
      ];
      if (res.promotedUserId) clearLines.push(describePromotionAudit(res.promotedUserId, loadStore(), eventId));
      auditLog(client, eventId, clearLines);
    }
    if (!res.ok) {
      await interaction.reply({ content: res.message, flags: MessageFlags.Ephemeral });
      return;
    }

    const updatedPayload = buildEventPayload(eventId, false, interaction.guild);
    const channel = await client.channels.fetch(data.event.channel_id).catch(() => null);
    if (channel?.isTextBased() && data.event.message_id && updatedPayload) {
      const eventMsg = await channel.messages.fetch(data.event.message_id).catch(() => null);
      if (eventMsg) await eventMsg.edit(updatedPayload).catch(() => {});
    }

    await syncEventThread(client, eventId);

    if (res.vacatedAccepted) {
      await handleAcceptedDropout(client, eventId, { promotedUserId: res.promotedUserId, guild: interaction.guild });
    } else if (res.ok && !res.unchanged) {
      await maybePostOpenSpotFilledFollowUp(client, eventId, interaction.guild);
    }

    await interaction.reply({ content: res.message, flags: MessageFlags.Ephemeral });
    return;
  }

  // Signup buttons on published event
  if (interaction.isButton() && interaction.customId.startsWith('signup:')) {
    const [, eventId, action] = interaction.customId.split(':');
    const data = getEventWithDetails(eventId);

    if (!data) {
      await interaction.reply({ content: 'This event no longer exists.', flags: MessageFlags.Ephemeral });
      return;
    }

    const isSherpa = memberHasSherpaRole(interaction.member);
    const actorDisplayName = getActorDisplayName(interaction);
    const result = handleSignupAction(
      eventId,
      action,
      interaction.user.id,
      isSherpa,
      actorDisplayName
    );

    if (!result.ok) {
      await interaction.reply({ content: result.message, flags: MessageFlags.Ephemeral });
      return;
    }

    {
      const signupLines = [
        describeSignupAudit(
          interaction.user.id,
          actorDisplayName,
          result.previousStatus ?? null,
          result.newStatus ?? null,
          result.isSherpa
        ),
      ];
      if (result.promotedUserId) signupLines.push(describePromotionAudit(result.promotedUserId, loadStore(), eventId));
      auditLog(client, eventId, signupLines);
    }

    // Keep any other participants' display names up to date if already cached in guild
    if (interaction.guild) {
      const freshData = getEventWithDetails(eventId);
      for (const s of freshData?.signups ?? []) {
        if (!s.display_name) {
          const cachedMember = interaction.guild.members.cache.get(s.user_id);
          const cachedName = getActorDisplayName(cachedMember, cachedMember?.user ?? null);
          if (cachedName) updateSignupDisplayName(eventId, s.user_id, cachedName);
        }
      }
    }

    const updatedPayload = buildEventPayload(eventId, false, interaction.guild);
    if (updatedPayload) {
      await interaction.update(updatedPayload);
    }

    await interaction
      .followUp({ content: result.message, flags: MessageFlags.Ephemeral })
      .catch(() => {});
    await syncEventThread(client, eventId);

    if (result.vacatedAccepted) {
      await handleAcceptedDropout(client, eventId, {
        promotedUserId: result.promotedUserId,
        guild: interaction.guild,
      });
    } else {
      await maybePostOpenSpotFilledFollowUp(client, eventId, interaction.guild);
    }
  }
});

if (!process.argv.includes('--no-login')) {
  client.login(process.env.DISCORD_TOKEN);
}

// Exported for tests (import with --no-login so the bot does not connect).
export {
  client,
  handleSignupAction,
  adminAddUserToSlot,
  adminRemoveUser,
  auditLog,
  auditEventCreated,
  getAuditMapFile,
  loadAuditMap,
  buildAuditThreadName,
  processDueCheckins,
  getDueCheckinEvents,
  sendBackfillConfirmationDm,
  handleAcceptedDropout,
  handleCheckinButtonInteraction,
  postOpenSpotAlert,
  loadStore,
  processDueLobbyThreads,
  ensureEventLobbyThread,
  processDueCheckinReprompts,
  maybePostOpenSpotFilledFollowUp,
  findLfgChannel,
  syncLfgPost,
  processDueLfgHourPosts,
};

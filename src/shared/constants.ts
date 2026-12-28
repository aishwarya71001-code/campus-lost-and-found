export const ITEM_CATEGORIES = [
  'ID Card',
  'Electronics',
  'Earphones',
  'Water Bottles',
  'Books',
  'Calculators',
  'Bags',
  'Wallets',
  'Stationery',
  'Others',
] as const;

export type ItemCategory = (typeof ITEM_CATEGORIES)[number];

export const CAMPUS_LOCATIONS = [
  'Library',
  'Canteen',
  'Classrooms',
  'Laboratories',
  'Playground',
  'Parking Area',
  'Auditorium',
  'College Entrance',
  'Hostel',
  'Other Locations',
] as const;

export type CampusLocation = (typeof CAMPUS_LOCATIONS)[number];

export const ITEM_COLORS = [
  'Black',
  'White',
  'Navy Blue',
  'Blue',
  'Grey',
  'Silver',
  'Brown',
  'Red',
  'Green',
  'Yellow',
  'Pink',
  'Purple',
  'Orange',
  'Gold',
  'Multicolor',
] as const;

export const DEPARTMENTS = [
  'Computer Science & Engineering',
  'Information Science & Engineering',
  'Electronics & Communication',
  'Mechanical Engineering',
  'Civil Engineering',
  'Electrical & Electronics',
  'Artificial Intelligence & ML',
  'Master of Business Administration',
  'Applied Sciences',
] as const;

export const SEMESTERS = ['1', '2', '3', '4', '5', '6', '7', '8'] as const;

export const ITEM_STATUSES = [
  'open',
  'matched',
  'claim_pending',
  'returned',
  'archived',
] as const;

export type ItemStatus = (typeof ITEM_STATUSES)[number];

export const STATUS_LABELS: Record<string, string> = {
  open: 'Open',
  matched: 'Match Found',
  claim_pending: 'Claim Pending',
  returned: 'Returned',
  archived: 'Archived',
  pending: 'Pending',
  approved: 'Approved',
  rejected: 'Rejected',
  suggested: 'Possible Match',
  dismissed: 'Dismissed',
  claimed: 'Claimed',
  verified: 'Verified Return',
};

export const INITIAL_ADMIN_EMAIL = 'aishwarya71001@gmail.com';

// Proximity scores (0..1) between campus locations for location-based matching
export const LOCATION_PROXIMITY: Record<string, Record<string, number>> = {
  Library: {
    Library: 1.0,
    Classrooms: 0.78,
    Laboratories: 0.7,
    Auditorium: 0.65,
    Canteen: 0.55,
    'College Entrance': 0.5,
    'Parking Area': 0.4,
    Hostel: 0.35,
    Playground: 0.35,
    'Other Locations': 0.45,
  },
  Canteen: {
    Canteen: 1.0,
    Playground: 0.75,
    Hostel: 0.68,
    Classrooms: 0.62,
    Library: 0.55,
    Auditorium: 0.55,
    'Parking Area': 0.5,
    'College Entrance': 0.48,
    Laboratories: 0.45,
    'Other Locations': 0.45,
  },
  Classrooms: {
    Classrooms: 1.0,
    Library: 0.78,
    Laboratories: 0.82,
    Auditorium: 0.65,
    Canteen: 0.62,
    'College Entrance': 0.52,
    'Parking Area': 0.42,
    Hostel: 0.35,
    Playground: 0.38,
    'Other Locations': 0.45,
  },
  Laboratories: {
    Laboratories: 1.0,
    Classrooms: 0.82,
    Library: 0.7,
    Auditorium: 0.55,
    Canteen: 0.45,
    'Parking Area': 0.42,
    'College Entrance': 0.4,
    Hostel: 0.3,
    Playground: 0.3,
    'Other Locations': 0.45,
  },
  Playground: {
    Playground: 1.0,
    Canteen: 0.75,
    Hostel: 0.72,
    'Parking Area': 0.55,
    'College Entrance': 0.5,
    Auditorium: 0.48,
    Classrooms: 0.38,
    Library: 0.35,
    Laboratories: 0.3,
    'Other Locations': 0.45,
  },
  'Parking Area': {
    'Parking Area': 1.0,
    'College Entrance': 0.88,
    Playground: 0.55,
    Canteen: 0.5,
    Hostel: 0.45,
    Auditorium: 0.45,
    Classrooms: 0.42,
    Laboratories: 0.42,
    Library: 0.4,
    'Other Locations': 0.45,
  },
  Auditorium: {
    Auditorium: 1.0,
    Library: 0.65,
    Classrooms: 0.65,
    'College Entrance': 0.6,
    Canteen: 0.55,
    Laboratories: 0.55,
    Playground: 0.48,
    'Parking Area': 0.45,
    Hostel: 0.38,
    'Other Locations': 0.45,
  },
  'College Entrance': {
    'College Entrance': 1.0,
    'Parking Area': 0.88,
    Auditorium: 0.6,
    Classrooms: 0.52,
    Library: 0.5,
    Playground: 0.5,
    Canteen: 0.48,
    Laboratories: 0.4,
    Hostel: 0.38,
    'Other Locations': 0.45,
  },
  Hostel: {
    Hostel: 1.0,
    Playground: 0.72,
    Canteen: 0.68,
    'Parking Area': 0.45,
    Auditorium: 0.38,
    'College Entrance': 0.38,
    Library: 0.35,
    Classrooms: 0.35,
    Laboratories: 0.3,
    'Other Locations': 0.45,
  },
  'Other Locations': {
    'Other Locations': 1.0,
    Library: 0.45,
    Canteen: 0.45,
    Classrooms: 0.45,
    Laboratories: 0.45,
    Playground: 0.45,
    'Parking Area': 0.45,
    Auditorium: 0.45,
    'College Entrance': 0.45,
    Hostel: 0.45,
  },
};

export interface UserProfile {
  id: number;
  email: string;
  name: string;
  role: 'student' | 'admin';
  usn: string | null;
  department: string | null;
  semester: string | null;
  isActive: boolean;
  profileComplete: boolean;
  createdAt: string;
}

export interface ItemImageRecord {
  id: number;
  itemType: 'lost' | 'found';
  itemId: number;
  imageUrl: string;
  mimeType: string;
  aiLabel: string | null;
  aiDominantColor: string | null;
  aiDescription: string | null;
  createdAt: string;
}

export interface CampusItem {
  id: number;
  itemType: 'lost' | 'found';
  userId: number;
  reporterName: string | null;
  reporterDepartment: string | null;
  reporterUsn: string | null;
  title: string;
  category: string;
  description: string;
  color: string;
  eventDate: string;
  eventTime: string | null;
  location: string;
  privateProofNotes?: string | null;
  isAnonymous: boolean;
  aiSuggestedCategory: string | null;
  aiVisualTags: string[];
  status: ItemStatus;
  isDuplicateFlagged: boolean;
  images: ItemImageRecord[];
  createdAt: string;
  updatedAt: string;
}

export interface AiMatchRecord {
  id: number;
  lostItemId: number;
  foundItemId: number;
  score: number;
  textScore: number;
  categoryScore: number;
  colorScore: number;
  imageScore: number;
  locationScore: number;
  timeScore: number;
  reasons: string[];
  analysisMethod: 'gemini' | 'similarity_fallback';
  status: 'suggested' | 'dismissed' | 'claimed' | 'verified';
  createdAt: string;
  lostItem: CampusItem;
  foundItem: CampusItem;
}

export interface NotificationRecord {
  id: number;
  userId: number;
  type: string;
  title: string;
  message: string;
  relatedItemType: string | null;
  relatedItemId: number | null;
  relatedMatchId: number | null;
  relatedClaimId: number | null;
  isRead: boolean;
  createdAt: string;
}

export interface VerificationAnswer {
  question: string;
  answer: string;
}

export interface ClaimRequestRecord {
  id: number;
  foundItemId: number;
  lostItemId: number | null;
  claimantId: number;
  claimantName: string;
  claimantEmail: string;
  claimantUsn: string | null;
  claimantDepartment: string | null;
  proofDetails: string;
  verificationAnswers: VerificationAnswer[];
  additionalNotes: string | null;
  status: 'pending' | 'approved' | 'rejected';
  adminReviewerId: number | null;
  reviewerName: string | null;
  reviewNotes: string | null;
  handoverCode: string | null;
  handoverExpiresAt: string | null;
  handoverVerifiedAt: string | null;
  reviewedAt: string | null;
  createdAt: string;
  foundItem: CampusItem;
  lostItem: CampusItem | null;
}

export interface WatchlistRecord {
  id: number;
  category: string;
  location: string | null;
  createdAt: string;
}

export interface AssistantLink {
  label: string;
  route: string;
}

export interface AssistantRefItem {
  itemType: 'lost' | 'found';
  id: number;
  title: string;
  location: string;
  status: string;
}

export interface ChatMessageRecord {
  id: number;
  role: 'user' | 'assistant';
  content: string;
  suggestedLinks: AssistantLink[];
  referencedItems: AssistantRefItem[];
  createdAt: string;
}

export interface MapLocationSummary {
  location: string;
  lostCount: number;
  foundCount: number;
  totalCount: number;
}

export function getVerificationQuestions(category: string): string[] {
  switch (category) {
    case 'ID Card':
      return [
        'What is the exact USN or department printed on the card?',
        'Are there any stickers, holes, or lanyard details?',
      ];
    case 'Earphones':
    case 'Electronics':
      return [
        'Describe any scratch, engraving, sticker, or case mark inside or outside.',
        'What brand/model or unique Bluetooth/device name does it use?',
      ];
    case 'Water Bottles':
      return [
        'Are there any dents, decals, initials, or lid wear on the bottle?',
        'Approximately what capacity (e.g., 500ml, 750ml, 1L) is it?',
      ];
    case 'Calculators':
      return [
        'Describe any faded button, cover tape, or name written on the back.',
        'What exact model series is it?',
      ];
    case 'Wallets':
      return [
        'Name at least two items, slips, or cards inside the wallet.',
        'Describe any inner pocket stitching or coin pouch detail.',
      ];
    case 'Bags':
      return [
        'List at least two specific items inside the bag or front pocket.',
        'Describe any keychain, zipper pull, or wear mark.',
      ];
    case 'Books':
      return [
        'What subject notes, name, or marking appears on the first few pages?',
        'Describe the binding color or bookmarks inside.',
      ];
    default:
      return [
        'What unique mark, sticker, or scratch identifies this item as yours?',
        'Where and roughly when did you last have it?',
      ];
  }
}

export interface ReturnedItemRecord {
  id: number;
  foundItemId: number;
  lostItemId: number | null;
  claimRequestId: number | null;
  ownerName: string | null;
  finderName: string | null;
  verifiedByName: string | null;
  itemTitle: string;
  itemCategory: string;
  handoverLocation: string;
  handoverNotes: string | null;
  returnedAt: string;
}

export interface FeedbackRecord {
  id: number;
  userId: number;
  userName: string;
  returnedItemId: number | null;
  rating: number;
  comment: string;
  createdAt: string;
}

export function formatRelativeDate(dateStr: string): string {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatShortDate(dateStr: string): string {
  if (!dateStr) return '';
  const parts = dateStr.split('-');
  if (parts.length === 3) {
    const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
    }
  }
  return formatRelativeDate(dateStr);
}

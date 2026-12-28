import { eq, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  aiMatches,
  claimRequests,
  feedback,
  foundItems,
  itemImages,
  lostItems,
  notifications,
  returnedItems,
  users,
} from '../db/schema.ts';
import { INITIAL_ADMIN_EMAIL } from '../shared/constants.ts';
import { computeSimilarityFallback } from './ai-engine.ts';

let seedRan = false;

export async function seedDatabaseIfEmpty(): Promise<void> {
  if (seedRan) return;
  seedRan = true;

  try {
    const existing = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(lostItems);
    if ((existing[0]?.count ?? 0) > 0) {
      return;
    }

    console.log('Seeding CampusFind sample dataset...');

    const adminRows = await db
      .insert(users)
      .values({
        email: INITIAL_ADMIN_EMAIL,
        name: 'Aishwarya Rao',
        role: 'admin',
        usn: 'ADM-001',
        department: 'Campus Security & Student Affairs',
        semester: 'Staff',
        profileComplete: true,
        isActive: true,
      })
      .onConflictDoUpdate({
        target: users.email,
        set: { role: 'admin', updatedAt: new Date() },
      })
      .returning();
    const admin = adminRows[0]!;

    const sampleStudents = [
      {
        email: 'aarav.mehta@campus.edu',
        name: 'Aarav Mehta',
        usn: '1CS22CS014',
        department: 'Computer Science & Engineering',
        semester: '5',
      },
      {
        email: 'diya.nair@campus.edu',
        name: 'Diya Nair',
        usn: '1CS22EC039',
        department: 'Electronics & Communication',
        semester: '5',
      },
      {
        email: 'rohan.kulkarni@campus.edu',
        name: 'Rohan Kulkarni',
        usn: '1CS23AI021',
        department: 'Artificial Intelligence & ML',
        semester: '3',
      },
      {
        email: 'ananya.shetty@campus.edu',
        name: 'Ananya Shetty',
        usn: '1CS21IS008',
        department: 'Information Science & Engineering',
        semester: '7',
      },
      {
        email: 'karthik.iyer@campus.edu',
        name: 'Karthik Iyer',
        usn: '1CS23ME045',
        department: 'Mechanical Engineering',
        semester: '3',
      },
    ];

    const studentMap: Record<string, typeof users.$inferSelect> = {};
    for (const s of sampleStudents) {
      const inserted = await db
        .insert(users)
        .values({
          ...s,
          role: 'student',
          profileComplete: true,
          isActive: true,
        })
        .onConflictDoUpdate({
          target: users.email,
          set: { name: s.name },
        })
        .returning();
      studentMap[s.email] = inserted[0]!;
    }

    const aarav = studentMap['aarav.mehta@campus.edu']!;
    const diya = studentMap['diya.nair@campus.edu']!;
    const rohan = studentMap['rohan.kulkarni@campus.edu']!;
    const ananya = studentMap['ananya.shetty@campus.edu']!;
    const karthik = studentMap['karthik.iyer@campus.edu']!;

    const today = new Date();
    const daysAgo = (n: number) => {
      const d = new Date(today);
      d.setDate(d.getDate() - n);
      return d.toISOString().slice(0, 10);
    };

    // Lost items
    const insertedLost = await db
      .insert(lostItems)
      .values([
        {
          userId: aarav.id,
          title: 'Black Bluetooth Earbuds',
          category: 'Earphones',
          description: 'Black Bluetooth earbuds lost near the library quiet reading zone after evening study hours. Comes in a matte black compact charging case.',
          color: 'Black',
          lostDate: daysAgo(1),
          lostTime: '17:30',
          location: 'Library',
          privateProofNotes: 'Small hairline scratch near the bottom hinge and a tiny blue dot inside the lid.',
          isAnonymous: false,
          aiSuggestedCategory: 'Earphones',
          aiVisualTags: ['black', 'wireless', 'earbuds', 'charging case', 'matte'],
          status: 'matched',
        },
        {
          userId: diya.id,
          title: 'Dark Navy Insulated Water Bottle',
          category: 'Water Bottles',
          description: 'Matte navy blue stainless steel water bottle with a silver loop handle lid. Left on a table near the south window.',
          color: 'Navy Blue',
          lostDate: daysAgo(2),
          lostTime: '13:15',
          location: 'Canteen',
          privateProofNotes: 'Dented base on one side and faint initials D.N. underneath.',
          isAnonymous: false,
          aiSuggestedCategory: 'Water Bottles',
          aiVisualTags: ['navy', 'bottle', 'stainless steel', 'silver cap'],
          status: 'claim_pending',
        },
        {
          userId: rohan.id,
          title: 'Scientific Graphing Calculator',
          category: 'Calculators',
          description: 'Dark charcoal and silver scientific calculator misplaced after the linear algebra quiz in Room 304.',
          color: 'Silver',
          lostDate: daysAgo(3),
          lostTime: '11:00',
          location: 'Classrooms',
          privateProofNotes: 'Red DEL button slightly faded and back cover has a tiny masking tape strip.',
          isAnonymous: false,
          aiSuggestedCategory: 'Calculators',
          aiVisualTags: ['calculator', 'silver', 'charcoal', 'keypad'],
          status: 'matched',
        },
        {
          userId: ananya.id,
          title: 'Student ID Card with Lanyard',
          category: 'ID Card',
          description: 'College ID card belonging to Information Science department with blue campus lanyard dropped near the main gate.',
          color: 'Blue',
          lostDate: daysAgo(4),
          lostTime: '09:10',
          location: 'College Entrance',
          privateProofNotes: 'Valid through 2027, barcode corner slightly bent.',
          isAnonymous: false,
          aiSuggestedCategory: 'ID Card',
          aiVisualTags: ['id card', 'lanyard', 'blue'],
          status: 'open',
        },
        {
          userId: karthik.id,
          title: 'Brown Leather Bifold Wallet',
          category: 'Wallets',
          description: 'Classic dark brown pebbled leather wallet misplaced near the auditorium lobby after the tech fest keynote.',
          color: 'Brown',
          lostDate: daysAgo(6),
          lostTime: '16:20',
          location: 'Auditorium',
          privateProofNotes: 'Contains a metro travel card and a folded library receipt inside the left sleeve.',
          isAnonymous: true,
          aiSuggestedCategory: 'Wallets',
          aiVisualTags: ['wallet', 'brown', 'leather', 'bifold'],
          status: 'returned',
        },
        {
          userId: aarav.id,
          title: 'Data Structures Spiral Notebook',
          category: 'Books',
          description: 'Handwritten DSA lecture notebook with blue hardcover and graph algorithms notes left in Lab 2.',
          color: 'Blue',
          lostDate: daysAgo(9),
          lostTime: '15:00',
          location: 'Laboratories',
          privateProofNotes: 'Front page has a handwritten index of sorting algorithms.',
          isAnonymous: false,
          aiSuggestedCategory: 'Books',
          aiVisualTags: ['notebook', 'spiral', 'blue', 'paper'],
          status: 'open',
        },
      ])
      .returning();

    // Found items
    const insertedFound = await db
      .insert(foundItems)
      .values([
        {
          userId: diya.id,
          title: 'Black Wireless Earphones in Case',
          category: 'Earphones',
          description: 'I found black wireless earphones close to the library desk on the second floor beside a study book. Handed safely to the library front desk.',
          color: 'Black',
          foundDate: daysAgo(1),
          foundTime: '18:05',
          location: 'Library',
          privateNotes: 'Stored in Library Security Locker #B4.',
          isAnonymous: false,
          aiSuggestedCategory: 'Earphones',
          aiVisualTags: ['black', 'wireless', 'earphones', 'charging case', 'matte'],
          status: 'matched',
        },
        {
          userId: karthik.id,
          title: 'Navy Blue Steel Thermos Bottle',
          category: 'Water Bottles',
          description: 'Found a dark navy insulated metal bottle with silver loop cap sitting on a grey bench by the canteen window.',
          color: 'Navy Blue',
          foundDate: daysAgo(2),
          foundTime: '14:00',
          location: 'Canteen',
          privateNotes: 'Kept with Canteen Supervisor Office.',
          isAnonymous: false,
          aiSuggestedCategory: 'Water Bottles',
          aiVisualTags: ['navy', 'bottle', 'metal', 'silver lid'],
          status: 'claim_pending',
        },
        {
          userId: ananya.id,
          title: 'Silver & Black Scientific Calculator',
          category: 'Calculators',
          description: 'Left behind on the middle row bench in the main classroom block next to a spiral notebook.',
          color: 'Grey',
          foundDate: daysAgo(3),
          foundTime: '12:15',
          location: 'Classrooms',
          privateNotes: 'Deposited at Department Office Reception.',
          isAnonymous: false,
          aiSuggestedCategory: 'Calculators',
          aiVisualTags: ['calculator', 'silver', 'black', 'buttons'],
          status: 'matched',
        },
        {
          userId: rohan.id,
          title: 'Navy Blue Canvas College Backpack',
          category: 'Bags',
          description: 'Spotted an unattended dark navy canvas backpack with silver zippers on the concrete bench near the hostel walkway.',
          color: 'Navy Blue',
          foundDate: daysAgo(2),
          foundTime: '17:45',
          location: 'Hostel',
          privateNotes: 'Contains textbooks; held at main security desk pending proof of contents.',
          isAnonymous: false,
          aiSuggestedCategory: 'Bags',
          aiVisualTags: ['backpack', 'navy', 'canvas', 'silver zipper'],
          status: 'open',
        },
        {
          userId: aarav.id,
          title: 'Dark Brown Leather Wallet',
          category: 'Wallets',
          description: 'Found a neatly folded dark brown leather wallet near the auditorium reception counter after the afternoon session.',
          color: 'Brown',
          foundDate: daysAgo(6),
          foundTime: '16:50',
          location: 'Auditorium',
          privateNotes: 'Returned after admin verification.',
          isAnonymous: false,
          aiSuggestedCategory: 'Wallets',
          aiVisualTags: ['wallet', 'brown', 'leather'],
          status: 'returned',
        },
        {
          userId: diya.id,
          title: 'USB-C Laptop Charger Adapter',
          category: 'Electronics',
          description: 'White 65W USB-C power brick and braided cable discovered under the parking entrance pavilion bench.',
          color: 'White',
          foundDate: daysAgo(5),
          foundTime: '10:30',
          location: 'Parking Area',
          privateNotes: 'Currently held at Main Security Desk.',
          isAnonymous: true,
          aiSuggestedCategory: 'Electronics',
          aiVisualTags: ['charger', 'white', 'cable', 'adapter'],
          status: 'open',
        },
      ])
      .returning();

    const [lEarbuds, lBottle, lCalc, , lWallet] = insertedLost;
    const [fEarbuds, fBottle, fCalc, fBackpack, fWallet] = insertedFound;

    // Attach our generated realistic images to the matching records
    await db.insert(itemImages).values([
      {
        itemType: 'found',
        itemId: fEarbuds!.id,
        imageUrl: '/src/assets/images/item_black_earbuds_1798118239674.jpg',
        mimeType: 'image/jpeg',
        aiLabel: 'Black wireless earbuds',
        aiDominantColor: 'Black',
        aiDescription: 'Matte black wireless earbuds inside an open compact charging case on a wooden desk.',
      },
      {
        itemType: 'lost',
        itemId: lEarbuds!.id,
        imageUrl: '/src/assets/images/item_black_earbuds_1798118239674.jpg',
        mimeType: 'image/jpeg',
        aiLabel: 'Black Bluetooth earbuds',
        aiDominantColor: 'Black',
        aiDescription: 'Reference image of matte black true wireless earbuds in case.',
      },
      {
        itemType: 'found',
        itemId: fBottle!.id,
        imageUrl: '/src/assets/images/item_water_bottle_1798118242429.jpg',
        mimeType: 'image/jpeg',
        aiLabel: 'Navy insulated bottle',
        aiDominantColor: 'Navy Blue',
        aiDescription: 'Matte navy blue stainless steel water bottle with a silver loop handle lid.',
      },
      {
        itemType: 'found',
        itemId: fCalc!.id,
        imageUrl: '/src/assets/images/item_scientific_calculator_1798118239626.jpg',
        mimeType: 'image/jpeg',
        aiLabel: 'Scientific calculator',
        aiDominantColor: 'Silver',
        aiDescription: 'Dark charcoal and silver scientific calculator on a white classroom desk.',
      },
      {
        itemType: 'found',
        itemId: fBackpack!.id,
        imageUrl: '/src/assets/images/item_navy_backpack_1798118242451.jpg',
        mimeType: 'image/jpeg',
        aiLabel: 'Navy canvas backpack',
        aiDominantColor: 'Navy Blue',
        aiDescription: 'Dark navy canvas backpack with silver zippers on a stone campus bench.',
      },
      {
        itemType: 'found',
        itemId: fWallet!.id,
        imageUrl: '/src/assets/images/item_leather_wallet_1798118242909.jpg',
        mimeType: 'image/jpeg',
        aiLabel: 'Brown leather wallet',
        aiDominantColor: 'Brown',
        aiDescription: 'Folded dark brown pebbled leather bifold wallet on a light reception desk.',
      },
    ]);

    // Compute genuine fallback similarity scores for seeded pairs
    const pairs = [
      {
        lost: lEarbuds!,
        found: fEarbuds!,
        lostImg: '/src/assets/images/item_black_earbuds_1798118239674.jpg',
        foundImg: '/src/assets/images/item_black_earbuds_1798118239674.jpg',
        status: 'suggested',
      },
      {
        lost: lBottle!,
        found: fBottle!,
        lostImg: null,
        foundImg: '/src/assets/images/item_water_bottle_1798118242429.jpg',
        status: 'claimed',
      },
      {
        lost: lCalc!,
        found: fCalc!,
        lostImg: null,
        foundImg: '/src/assets/images/item_scientific_calculator_1798118239626.jpg',
        status: 'suggested',
      },
      {
        lost: lWallet!,
        found: fWallet!,
        lostImg: null,
        foundImg: '/src/assets/images/item_leather_wallet_1798118242909.jpg',
        status: 'verified',
      },
    ];

    const createdMatches = [];
    for (const pair of pairs) {
      const scored = computeSimilarityFallback(
        {
          id: pair.lost.id,
          title: pair.lost.title,
          category: pair.lost.category,
          description: pair.lost.description,
          color: pair.lost.color,
          eventDate: pair.lost.lostDate,
          eventTime: pair.lost.lostTime,
          location: pair.lost.location,
          aiVisualTags: pair.lost.aiVisualTags,
          primaryImageUrl: pair.lostImg,
          primaryImageLabel: pair.lost.title,
        },
        {
          id: pair.found.id,
          title: pair.found.title,
          category: pair.found.category,
          description: pair.found.description,
          color: pair.found.color,
          eventDate: pair.found.foundDate,
          eventTime: pair.found.foundTime,
          location: pair.found.location,
          aiVisualTags: pair.found.aiVisualTags,
          primaryImageUrl: pair.foundImg,
          primaryImageLabel: pair.found.title,
        },
      );

      const mRows = await db
        .insert(aiMatches)
        .values({
          lostItemId: pair.lost.id,
          foundItemId: pair.found.id,
          score: scored.score,
          textScore: scored.textScore,
          categoryScore: scored.categoryScore,
          colorScore: scored.colorScore,
          imageScore: scored.imageScore,
          locationScore: scored.locationScore,
          timeScore: scored.timeScore,
          reasonsJson: scored.reasons,
          analysisMethod: scored.analysisMethod,
          status: pair.status,
        })
        .onConflictDoNothing()
        .returning();
      if (mRows[0]) createdMatches.push(mRows[0]);
    }

    // Pending claim request for the navy bottle
    const pendingClaims = await db
      .insert(claimRequests)
      .values([
        {
          foundItemId: fBottle!.id,
          lostItemId: lBottle!.id,
          claimantId: diya.id,
          proofDetails: 'Small dent near the bottom rim and faint initials D.N. written in silver marker underneath.',
          additionalNotes: 'Can pick up from the Canteen Supervisor Office after 3 PM.',
          status: 'pending',
        },
        {
          foundItemId: fWallet!.id,
          lostItemId: lWallet!.id,
          claimantId: karthik.id,
          proofDetails: 'Metro travel card inside front sleeve and folded library slip stamped last week.',
          additionalNotes: 'Verified in person at the Auditorium Security Desk.',
          status: 'approved',
          adminReviewerId: admin.id,
          reviewNotes: 'Confirmed contents in person against proof notes.',
          reviewedAt: new Date(today.getTime() - 1000 * 60 * 60 * 24 * 5),
        },
      ])
      .returning();

    const approvedClaim = pendingClaims[1]!;

    // Returned item log
    const returnedRows = await db
      .insert(returnedItems)
      .values({
        foundItemId: fWallet!.id,
        lostItemId: lWallet!.id,
        claimRequestId: approvedClaim.id,
        ownerId: karthik.id,
        finderId: aarav.id,
        verifiedByAdminId: admin.id,
        handoverLocation: 'Auditorium Security Desk',
        handoverNotes: 'Returned cleanly with student ID verification completed.',
        returnedAt: new Date(today.getTime() - 1000 * 60 * 60 * 24 * 5),
      })
      .returning();

    // Feedback
    await db.insert(feedback).values([
      {
        userId: karthik.id,
        returnedItemId: returnedRows[0]!.id,
        rating: 5,
        comment: 'Got matched within an hour of posting my wallet report. Private verification made the handover smooth and reassuring.',
      },
      {
        userId: aarav.id,
        returnedItemId: null,
        rating: 5,
        comment: 'Much better than checking five WhatsApp groups after losing something near the library.',
      },
    ]);

    // Seed notifications
    await db.insert(notifications).values([
      {
        userId: admin.id,
        type: 'claim_submitted',
        title: 'New Claim Awaiting Review',
        message: 'Diya Nair submitted ownership proof for "Navy Blue Steel Thermos Bottle" found at Canteen.',
        relatedItemType: 'found',
        relatedItemId: fBottle!.id,
        relatedClaimId: pendingClaims[0]!.id,
        isRead: false,
      },
      {
        userId: admin.id,
        type: 'match_found',
        title: 'High-Confidence Match Detected',
        message: `Possible match (${createdMatches[0]?.score ?? 85}%) linked between Black Bluetooth Earbuds and Black Wireless Earphones in Case.`,
        relatedItemType: 'found',
        relatedItemId: fEarbuds!.id,
        relatedMatchId: createdMatches[0]?.id ?? null,
        isRead: false,
      },
      {
        userId: aarav.id,
        type: 'match_found',
        title: 'Possible Match Found for Your Earbuds',
        message: 'CampusFind matched your lost "Black Bluetooth Earbuds" with a found report near the Library.',
        relatedItemType: 'found',
        relatedItemId: fEarbuds!.id,
        relatedMatchId: createdMatches[0]?.id ?? null,
        isRead: false,
      },
      {
        userId: diya.id,
        type: 'claim_submitted',
        title: 'Claim Request Submitted',
        message: 'Your claim for "Navy Blue Steel Thermos Bottle" is pending admin verification.',
        relatedItemType: 'found',
        relatedItemId: fBottle!.id,
        relatedClaimId: pendingClaims[0]!.id,
        isRead: false,
      },
      {
        userId: karthik.id,
        type: 'claim_approved',
        title: 'Claim Approved & Item Returned',
        message: 'Your brown leather wallet claim was verified at Auditorium Security Desk.',
        relatedItemType: 'found',
        relatedItemId: fWallet!.id,
        relatedClaimId: approvedClaim.id,
        isRead: true,
      },
    ]);

    // Ensure admin role stays enforced
    await db
      .update(users)
      .set({ role: 'admin' })
      .where(eq(users.email, INITIAL_ADMIN_EMAIL));

    console.log('CampusFind sample dataset seeded cleanly.');
  } catch (err) {
    console.error('Seed check error:', err);
  }
}

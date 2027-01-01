// Search topic pages (flightlineos.com/<slug>). Each answers one thing flight school owners search for,
// then points to the demo and the trial. Only claims that match the landing page and the app.
// Plain text only: the FAQ is also published to search engines.

export type Topic = {
  slug: string;
  /** Browser tab and search result title. */
  title: string;
  /** Search result snippet (~150–160 characters). */
  description: string;
  /** Short name for footer links. */
  nav: string;
  eyebrow: string;
  h1: string;
  intro: string;
  sections: { h2: string; body: string; bullets?: string[] }[];
  faq: { q: string; a: string }[];
};

export const TOPICS: Topic[] = [
  {
    slug: "flight-school-scheduling-software",
    title: "Flight School Scheduling Software | Flightline",
    description: "Schedule every airplane and instructor on one dispatch board. Students book their own flights, get reminders, and see lessons in their calendar. From $99/mo.",
    nav: "Scheduling",
    eyebrow: "Flight school scheduling software",
    h1: "Scheduling that keeps your airplanes flying and your phone quiet.",
    intro: "Flightline puts every airplane and instructor at your Part 61 school on one dispatch board, lets students book their own flights, and sends the confirmations and reminders for you. And when a flight lands, the same check-in bills it, logs the maintenance hours and starts the lesson notes.",
    sections: [
      {
        h2: "One board for the whole day",
        body: "See every airplane and every instructor side by side, with live METAR, TAF and radar on the same screen. Book, move or cancel a flight in a couple of taps. Booking conflicts are blocked before they happen, so the same airplane or instructor can't end up double-booked.",
        bullets: ["Dispatch board for every airplane and instructor", "Live METAR/TAF weather and radar", "Weather holds in one tap, with the student and instructor notified"],
      },
      {
        h2: "Students book their own flights",
        body: "Students pick an open time with an instructor and an airplane from their phone. Confirmations, changes and cancellations go out by email with a calendar invite, and everyone gets a reminder the day before.",
        bullets: ["Self-service booking for students and renters", "Booking, change and cancel emails with calendar invites", "Day-before flight reminders and phone notifications"],
      },
      {
        h2: "Lessons in the calendar they already use",
        body: "Instructors and students can subscribe to their Flightline schedule from Google, Apple or Outlook Calendar, so their lessons show up next to the rest of their life. Instructors can also link an outside calendar, and that time is blocked out so students can't book over it.",
        bullets: ["Flights show up in Google, Apple or Outlook Calendar", "Instructors block time from their other calendars"],
      },
      {
        h2: "Safety checks built into the schedule",
        body: "A grounding squawk locks that airplane on the board until maintenance clears it. Solo flights are blocked when the student's solo endorsement or medical has expired. The schedule won't let a flight go out that shouldn't.",
      },
    ],
    faq: [
      { q: "Can students book their own flights?", a: "Yes. Students book open times with an instructor and an airplane from their phone or computer, and the booking emails and calendar invites go out automatically." },
      { q: "Does it work on phones?", a: "Yes. Students and instructors add Flightline to their phone's home screen in a few taps. It opens full screen and sends notifications for bookings, weather holds and reminders." },
      { q: "How much does it cost?", a: "$99 a month for up to 4 airplanes, or $249 a month for 5 or more, with unlimited instructors and students on both. The first 30 days are free, and it's month to month." },
    ],
  },
  {
    slug: "flight-school-billing-software",
    title: "Flight School Billing Software | Automatic Flight Billing | Flightline",
    description: "Every flight billed at check-in, at your aircraft and instructor rates. Students pay by card from their phone, straight to your Stripe account. From $99/mo.",
    nav: "Billing & payments",
    eyebrow: "Flight school billing software",
    h1: "Every flight billed. Every student able to pay from their phone.",
    intro: "Missed flight slips and growing balances quietly cost Part 61 flight schools thousands. With Flightline, checking in a flight is the bill: the student is charged at your aircraft and instructor rates, the receipt is emailed, and they can pay by card right away.",
    sections: [
      {
        h2: "Billing happens at check-in",
        body: "Enter the Hobbs or tach when the airplane is back. Flightline works out the charges for the airplane and the instructor, adds them to the student's account and emails an itemized receipt. Wet or dry rates, Hobbs or tach, it's all set per airplane. Nothing to re-type into a spreadsheet at the end of the week.",
        bullets: ["Automatic charges at check-in (Hobbs or tach, wet or dry)", "Itemized receipts by email", "Discounts with a required reason, so nothing disappears quietly"],
      },
      {
        h2: "Students pay online, to your own account",
        body: "Every student has an account with a live balance. They can pay by card from their phone, and the money goes straight to your own Stripe account and then to your bank. Flightline never holds your money. Cash, check or a card at the front desk can be recorded in a couple of taps.",
        bullets: ["Student accounts with live balances", "Online card payments to your own Stripe", "Payments, credits and refunds tracked"],
      },
      {
        h2: "Fewer \"what do I owe?\" calls",
        body: "Students see every charge, payment and receipt in the app, so they don't have to call to ask. You see who owes what at a glance.",
      },
    ],
    faq: [
      { q: "Where does the students' money go?", a: "Straight to your own Stripe account, then to your bank. The account is yours, Flightline never holds your money, and we don't take a cut or add a monthly payment fee. You pay only Stripe's standard card fees." },
      { q: "Do we have to use Stripe?", a: "No. Online card payments from students' phones run through your own Stripe account, but they're optional. If you already use Square, Clover or your bank's card machine, keep it, and record each payment in Flightline in a couple of taps. Balances and receipts work the same either way." },
      { q: "Can students still pay at the front desk?", a: "Yes. Record cash, check or card payments in a couple of taps, and they show on the student's account and balance right away." },
      { q: "Does it handle wet and dry rates?", a: "Yes. Each airplane has its own rate and can be billed on Hobbs or tach time, wet or dry, and each instructor has their own rate." },
    ],
  },
  {
    slug: "aircraft-maintenance-tracking",
    title: "Aircraft Maintenance & Squawk Tracking for Flight Schools | Flightline",
    description: "Squawks from the ramp with photos, grounding squawks that block dispatch, and 100-hour and annual countdowns kept up to date by every check-in. From $99/mo.",
    nav: "Maintenance & squawks",
    eyebrow: "Aircraft maintenance tracking",
    h1: "No grounded airplane goes out because a note was on a clipboard.",
    intro: "At a busy Part 61 school or flying club, Flightline keeps maintenance where dispatch can see it. Squawks are logged from the ramp, a grounding squawk locks the airplane on the board, and 100-hour and annual countdowns update every time a flight is checked in.",
    sections: [
      {
        h2: "Squawks from the ramp, with photos",
        body: "Instructors and students report a squawk from their phone, right at the airplane, with photos. Minor squawks are logged for maintenance. Grounding squawks take the airplane off the schedule immediately.",
        bullets: ["Squawks logged from the ramp, with photos", "Grounding squawks block dispatch until cleared"],
      },
      {
        h2: "Countdowns that keep themselves current",
        body: "Every check-in updates the airplane's Hobbs and tach, so the 100-hour and annual countdowns are always right without anyone doing the math.",
        bullets: ["100-hour and annual countdowns", "Hobbs and tach updated by every check-in"],
      },
      {
        h2: "Endorsements and medicals, too",
        body: "Flightline tracks solo endorsements and medicals with their expiration dates, and blocks solo flights when either has expired.",
      },
    ],
    faq: [
      { q: "Who can report a squawk?", a: "Instructors, staff and students can all report a squawk from their phone, with photos." },
      { q: "What happens when an airplane is grounded?", a: "A grounding squawk takes the airplane off the dispatch board right away, so it can't be booked or flown until maintenance clears it." },
      { q: "Is this a full maintenance program?", a: "Flightline tracks squawks, groundings and the 100-hour and annual countdowns that dispatch needs. Your maintenance logbooks are still the official records." },
    ],
  },
  {
    slug: "flight-training-records-software",
    title: "Flight Training Records & Lesson Notes Software | Flightline",
    description: "Lesson notes after every flight, \"last time\" notes before the next one, checkride progress on every student's phone, and endorsement tracking. From $99/mo.",
    nav: "Training records",
    eyebrow: "Flight training records",
    h1: "No more \"So… what did we do last time?\"",
    intro: "Built for Part 61 training, every flight in Flightline can have lesson notes: what was covered, what went well, what to work on and what's next. They go to the student right away and show up at the start of the next lesson, so nobody has to remember.",
    sections: [
      {
        h2: "Lesson notes in 30 seconds",
        body: "Right after check-in, the instructor taps what was covered and adds a line or two. The notes go to the student's phone and email, and the next instructor sees them as \"Last time\" before the lesson starts.",
        bullets: ["Lesson notes sent to the student after every flight", "\"Last time\" notes before every lesson"],
      },
      {
        h2: "Students always know where they stand",
        body: "Each student's hours count toward the Private Pilot requirements automatically, and their checkride progress is on their phone. Transfer students' prior hours count too, and students can download their flight log for their logbook.",
        bullets: ["Checkride progress on every student's phone", "Prior hours count for transfer students", "Flight log download for the student's logbook"],
      },
      {
        h2: "Catch students before they quit",
        body: "Students who haven't flown in a while and have nothing booked are flagged, so you can reach out before they drift away.",
        bullets: ["Stalled students flagged before they quit", "Endorsement and medical expirations tracked"],
      },
    ],
    faq: [
      { q: "Does it replace the student's logbook?", a: "No. Students can download their flight log for their logbook, and the endorsement signed in the student's logbook is still the official one." },
      { q: "Is it built for Part 141?", a: "Flightline is built for Part 61 schools and flying clubs. It isn't built for Part 141 syllabus tracking or stage-check records." },
      { q: "Do instructors have to write long notes?", a: "No. They tap what was covered and add a short line about what to work on and what's next. It takes about 30 seconds." },
    ],
  },
  {
    slug: "flying-club-software",
    title: "Flying Club Scheduling & Billing Software | Flightline",
    description: "Members book the airplanes themselves, every flight is billed at check-in, and members pay by card. Squawks and maintenance countdowns included. From $99/mo.",
    nav: "Flying clubs",
    eyebrow: "Software for flying clubs",
    h1: "Run your flying club without a volunteer treasurer chasing members.",
    intro: "Flightline lets members book the airplanes themselves, bills every flight at check-in and lets members pay by card from their phone. Squawks and maintenance countdowns are in the same place, so every member sees the same, current picture.",
    sections: [
      {
        h2: "Members book and pay on their own",
        body: "Members book open times from their phone, get a confirmation and a reminder, and see the flight in their own calendar. After the flight, check-in charges their account at the club's rates and emails the receipt. They can pay by card right away, straight to the club's Stripe account.",
        bullets: ["Self-service booking for members", "Automatic charges at check-in, Hobbs or tach", "Online card payments to the club's own Stripe"],
      },
      {
        h2: "Safety the whole club can see",
        body: "Members report squawks from the ramp with photos. A grounding squawk locks the airplane on the schedule until it's cleared, and the 100-hour and annual countdowns stay current with every flight.",
        bullets: ["Grounding squawks block dispatch", "100-hour and annual countdowns", "Live METAR/TAF weather and radar"],
      },
      {
        h2: "Instruction, if your club offers it",
        body: "Club instructors get the same tools as a flight school: lesson notes, checkride progress for students, and endorsement tracking.",
      },
    ],
    faq: [
      { q: "Is the price per member?", a: "No. It's $99 a month for up to 4 airplanes, or $249 for 5 or more, with unlimited members and instructors." },
      { q: "Where do member payments go?", a: "Straight to the club's own Stripe account, then to the club's bank. Flightline never holds the money, and the club doesn't pay Flightline a cut either. Only Stripe's standard card fees apply." },
      { q: "Can we try it first?", a: "Yes. Click around a live demo school with no signup beyond your first name and email, or start a 30-day free trial with your own airplanes and members." },
    ],
  },
];

export const topicBySlug = (slug: string) => TOPICS.find((t) => t.slug === slug) ?? null;

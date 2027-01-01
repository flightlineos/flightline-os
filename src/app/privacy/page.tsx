import type { Metadata } from "next";
import Link from "next/link";
import LegalPage, { LEGAL } from "@/components/legal/LegalPage";

export const metadata: Metadata = {
  alternates: { canonical: "/privacy" }, title: "Privacy Policy · Flightline" };

export default function PrivacyPage() {
  const mail = <a href={`mailto:${LEGAL.email}`}>{LEGAL.email}</a>;
  return (
    <LegalPage
      title="Privacy Policy"
      intro={
        <>
          <p>
            {LEGAL.business} (&quot;Flightline,&quot; &quot;we,&quot; &quot;us&quot;) makes scheduling, billing and maintenance software for flight schools and flying clubs at {LEGAL.site}. This policy explains what information we collect, how we use it, who we share it with, and the choices you have.
          </p>
          <p>
            <strong>Short version:</strong> each flight school owns the information it puts into Flightline. We use it only to run the service for that school. We don&apos;t sell personal information, we don&apos;t use it for advertising, and card numbers never touch our servers.
          </p>
        </>
      }
    >
      <section>
        <h2>1. Who this policy covers</h2>
        <p>
          <strong>Schools.</strong> Flight schools, flying clubs and rental operators (&quot;schools&quot;) sign up for Flightline and add their staff, instructors and students. For the information a school enters about its people, the school decides what is collected and why, and we process it on the school&apos;s behalf. If you&apos;re a student or instructor, your school is your first point of contact for questions about your records, and we&apos;ll help them answer.
        </p>
        <p>
          <strong>Visitors and school owners.</strong> For people who visit our website or sign up a school, we decide how that information is used, as described below.
        </p>
      </section>

      <section>
        <h2>2. Information we collect</h2>
        <h3>When a school signs up</h3>
        <ul>
          <li>School name, home airport and time zone.</li>
          <li>The owner&apos;s name, email address, username and password (stored only as a secure one-way hash; we can&apos;t read it).</li>
          <li>Subscription details from our payment processor, Stripe (for example, whether the subscription is active). Stripe collects and stores the card; we never see the full card number.</li>
        </ul>
        <h3>What a school enters about its people</h3>
        <ul>
          <li>Name, email, mobile phone, username and role (admin, dispatcher, instructor or student).</li>
          <li>Pilot certificate number and medical class and expiration date, if the school enters them.</li>
          <li>Copies of a medical certificate or driver&apos;s license, if the school uploads them. These are the most sensitive records we hold. They&apos;re kept in private storage that only that school&apos;s admins and dispatchers can open, through links that expire after 10 minutes.</li>
          <li>Flight reservations, check-ins, Hobbs and tach times, instructor time, and notes.</li>
          <li>Account charges, payments, credits and receipts.</li>
          <li>Aircraft information, maintenance dates and squawk reports, including any photos attached to them.</li>
        </ul>
        <h3>Online payments</h3>
        <p>
          When a school turns on online payments, students pay through Stripe-hosted pages on the school&apos;s own Stripe account. If the school offers auto-pay and a student turns it on, Stripe stores the card. We keep only Stripe&apos;s reference IDs and a label such as &quot;Visa ••4242&quot; so we can show which card is on file and charge it after a flight.
        </p>
        <h3>Calendar links</h3>
        <ul>
          <li>Each instructor and student can get a private calendar link that shows their flights in Google, Apple or Outlook Calendar. Anyone who has the link can see those flights, so keep it private; you can turn it off and get a new one from your Profile at any time.</li>
          <li>If an instructor links an outside calendar, we read it regularly and keep only the times they&apos;re busy, so students can&apos;t book them then. We don&apos;t keep event names, locations, attendees or notes. Unlinking it deletes those busy times.</li>
        </ul>
        <h3>When you try the demo</h3>
        <ul>
          <li>Your first name and email address, so we can follow up about Flightline. The demo school itself holds made-up data and is deleted after a day.</li>
        </ul>
        <h3>Automatically</h3>
        <ul>
          <li>A sign-in cookie that keeps you signed in (see Cookies below).</li>
          <li>Basic technical logs kept by our hosting provider, such as IP address, browser type and the pages requested, used for security and troubleshooting.</li>
          <li>On our public pages (home, demo and trial), how you found us: the website or tagged link that brought you (for example a search engine, a social site, or a link with a campaign tag). We keep it in a cookie on your device for 90 days, and save it with your demo or trial signup so we know which links bring flight schools to Flightline. We also count visits per day by page and source. Those counts contain no name, email or IP address.</li>
          <li>Feedback you choose to send us from inside the app.</li>
          <li>If you turn on notifications, a notification address for that device, issued by your browser&apos;s or phone&apos;s push service (Apple, Google, Mozilla or Microsoft), so we can send you flight notifications. Turning notifications off, or removing your account, deletes it.</li>
        </ul>
      </section>

      <section>
        <h2>3. How we use information</h2>
        <ul>
          <li>To run the service: show schedules, bill flights, track maintenance and process the payments the school sets up.</li>
          <li>To send service emails: booking confirmations and changes, reminders the day before a flight, receipts, payment confirmations, password resets and welcome messages.</li>
          <li>To keep accounts secure, for example by limiting repeated sign-in attempts and signing out other devices after a password change.</li>
          <li>To bill schools for their Flightline subscription.</li>
          <li>To follow up with people who try the demo about Flightline. Reply to any of those emails to tell us to stop.</li>
          <li>To provide support, fix problems and improve Flightline.</li>
          <li>To meet legal obligations.</li>
        </ul>
        <p>We don&apos;t sell personal information or share it for advertising, and we don&apos;t use the information schools enter to market to their students.</p>
      </section>

      <section>
        <h2>4. Who we share it with</h2>
        <p>Inside a school, people see what their role allows. Students see their own flights and account. Staff see the school&apos;s schedule and records. One school can never see another school&apos;s data.</p>
        <p>We use these service providers to run Flightline. Each gets only what it needs:</p>
        <ul>
          <li><strong>Vercel</strong>: website and app hosting.</li>
          <li><strong>Supabase</strong>: database and private file storage.</li>
          <li><strong>Stripe</strong>: Flightline subscription billing and schools&apos; online payments.</li>
          <li><strong>Resend</strong>: delivering email.</li>
          <li><strong>Anthropic</strong>: answering questions school admins ask the setup helper, an AI assistant. It gets what the admin types, plus setup details such as tail numbers, how many people have been added and which rates are missing. We don&apos;t send it names, contact details or training records, so please don&apos;t type them in.</li>
          <li><strong>Apple, Google, Mozilla and Microsoft push services</strong>: delivering notifications to devices that turned them on. Notifications are encrypted so these services pass them along without being able to read them.</li>
        </ul>
        <p>
          Weather, map and radar images are loaded from aviationweather.gov (National Weather Service), Esri/ArcGIS and RainViewer. No personal information is sent to them, though like any website they can see your IP address when your browser loads their images.
        </p>
        <p>
          If a school sets up a connection to another system (a webhook), flight details are sent to the address the school chooses. That system is the school&apos;s responsibility.
        </p>
        <p>We may also disclose information if the law requires it, to protect someone&apos;s safety, or as part of a sale or reorganization of our business. In a sale, this policy would continue to apply to the information.</p>
      </section>

      <section>
        <h2>5. Cookies</h2>
        <p>
          We use one essential cookie to keep you signed in. Your browser also remembers a couple of display preferences on your device, such as the size of the schedule grid. On our public pages, one more cookie remembers how you first found us (a source such as a search engine or a tagged link, for up to 90 days), as described above. We don&apos;t use advertising or cross-site tracking cookies, and we don&apos;t use third-party analytics or advertising tools. If we ever add them, we&apos;ll update this policy first.
        </p>
      </section>

      <section>
        <h2>6. Security</h2>
        <ul>
          <li>All connections use HTTPS.</li>
          <li>Passwords are stored as salted, slow hashes.</li>
          <li>Each school&apos;s data is separated at the database level, and we regularly test that one school can&apos;t reach another&apos;s.</li>
          <li>Documents are kept in private storage, behind short-lived links.</li>
          <li>Repeated sign-in failures are rate-limited, and removing someone takes effect immediately.</li>
        </ul>
        <p>No system is perfectly secure. If we learn of a breach that affects your information, we&apos;ll notify the affected schools and people as the law requires.</p>
      </section>

      <section>
        <h2>7. How long we keep it</h2>
        <p>
          We keep a school&apos;s data while its account is open. After a school cancels, we may keep its data for up to 12 months so it can come back or ask for a copy, then delete it. Billing records may be kept longer where tax or accounting law requires. A school can ask us to delete its data sooner. Email {mail} and we&apos;ll do it within 30 days.
        </p>
      </section>

      <section>
        <h2>8. Your choices and rights</h2>
        <ul>
          <li>You can update your name and phone number on your Profile page. Your school can update your email.</li>
          <li>Students can turn off auto-pay and remove their saved card at any time.</li>
          <li>You can turn notifications on or off for each device on your Profile page, or in your phone&apos;s settings.</li>
          <li>You can ask for a copy of your information, or for it to be corrected or deleted. If you&apos;re a student or instructor, ask your school, or email us and we&apos;ll work with your school. Some records, such as flight and billing history, may need to be kept by your school.</li>
        </ul>
        <p>Depending on where you live, you may have additional rights under state privacy laws. Email {mail} to use them. We won&apos;t treat you differently for asking.</p>
      </section>

      <section>
        <h2>9. Children</h2>
        <p>
          Flightline is for flight schools and isn&apos;t directed to children under 13. We don&apos;t knowingly collect information from children under 13. Student pilots under 18 may have accounts created by their school, and the school is responsible for getting a parent&apos;s or guardian&apos;s permission. If you believe a child under 13 has an account, email {mail} and we&apos;ll remove it.
        </p>
      </section>

      <section>
        <h2>10. Changes and contact</h2>
        <p>
          If we make material changes to this policy, we&apos;ll update the date above and, for significant changes, tell school admins by email or in the app. Questions? Email {mail}. See also our <Link href="/terms">Terms of Service</Link>.
        </p>
      </section>
    </LegalPage>
  );
}

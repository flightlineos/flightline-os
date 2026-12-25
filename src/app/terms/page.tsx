import type { Metadata } from "next";
import Link from "next/link";
import LegalPage, { LEGAL } from "@/components/legal/LegalPage";

export const metadata: Metadata = {
  alternates: { canonical: "/terms" }, title: "Terms of Service · Flightline" };

export default function TermsPage() {
  const mail = <a href={`mailto:${LEGAL.email}`}>{LEGAL.email}</a>;
  return (
    <LegalPage
      title="Terms of Service"
      intro={
        <>
          <p>
            These terms are an agreement between {LEGAL.business} (&quot;Flightline,&quot; &quot;we,&quot; &quot;us&quot;) and the flight school, flying club or other business that signs up (&quot;the school,&quot; &quot;you&quot;), and they also apply to everyone the school gives an account. By creating an account or using Flightline, you agree to these terms and to our <Link href="/privacy">Privacy Policy</Link>.
          </p>
          <p>If you&apos;re signing up on behalf of a business, you confirm you&apos;re allowed to accept these terms for it.</p>
        </>
      }
    >
      <section>
        <h2>1. The service</h2>
        <p>
          Flightline is web software for scheduling flights, billing flight time, taking payments, and tracking squawks and maintenance deadlines. We may improve, change or remove features over time. If we remove something that matters to how you run your school, we&apos;ll tell you in advance.
        </p>
      </section>

      <section>
        <h2>2. Accounts</h2>
        <ul>
          <li>The school is responsible for who it adds, the roles it gives them, and everything done under its accounts.</li>
          <li>Keep passwords private. Tell us right away at {mail} if you think an account has been compromised.</li>
          <li>Remove people who should no longer have access. Removing or suspending someone takes effect immediately.</li>
          <li>You must give accurate information when you sign up.</li>
        </ul>
      </section>

      <section>
        <h2>3. Free trial, subscription and billing</h2>
        <ul>
          <li><strong>Trial.</strong> New schools get a 30-day free trial. We collect a payment card at sign-up through Stripe. If you don&apos;t cancel during the trial, your subscription starts and your card is charged on day 31.</li>
          <li><strong>Price.</strong> Your subscription is billed monthly, in advance, at the price shown when you signed up, plus any applicable taxes. Introductory pricing applies only for the period stated on the offer, after which the regular price applies.</li>
          <li><strong>Price changes.</strong> We may change prices. We&apos;ll give you at least 30 days&apos; notice by email before a change affects your subscription.</li>
          <li><strong>Auto-renewal.</strong> Your subscription renews every month until you cancel.</li>
          <li><strong>Cancelling.</strong> Admins can cancel at any time from Billing → Flightline subscription, or by emailing {mail}. Cancellation takes effect at the end of the current billing month, and you keep access until then.</li>
          <li><strong>Refunds.</strong> If your first paid month isn&apos;t worth it, email us within 30 days of that charge and we&apos;ll refund it. Otherwise, payments are non-refundable and we don&apos;t give credit for partial months.</li>
          <li><strong>Failed payments.</strong> If a payment fails and isn&apos;t fixed, we may suspend the account until it is.</li>
        </ul>
      </section>

      <section>
        <h2>4. Online payments from students</h2>
        <ul>
          <li>Online payments run through Stripe on the school&apos;s own Stripe account. Your use of Stripe is governed by your agreement with Stripe, and money from students goes directly to your Stripe account.</li>
          <li>The school sells flight training and rentals to its students, so the school is responsible for its prices and charges, refunds, receipts, chargebacks and disputes, and Stripe&apos;s fees. Flightline isn&apos;t a party to the payments between a school and its students.</li>
          <li>Each school chooses whether to offer auto-pay. With auto-pay, a student authorizes the school to charge their saved card for each completed flight. Students can turn auto-pay off at any time, and a school that stops offering it stops all automatic charges.</li>
          <li>Flightline doesn&apos;t currently charge a fee on student payments. If that changes, we&apos;ll tell you in advance and it won&apos;t apply until you&apos;ve had notice.</li>
        </ul>
      </section>

      <section>
        <h2>5. Aviation safety: please read</h2>
        <p>
          Flightline helps you run a flight operation. It does not make aeronautical, airworthiness or legal decisions, and it doesn&apos;t replace the judgment or records the regulations require.
        </p>
        <ul>
          <li><strong>The pilot in command</strong> remains directly responsible for, and is the final authority on, the operation of the aircraft, including whether to fly.</li>
          <li><strong>Weather</strong> in Flightline comes from public sources and may be delayed, incomplete or wrong. It isn&apos;t an official briefing. Get a proper preflight weather briefing from an approved source.</li>
          <li><strong>Maintenance tracking</strong>, such as 100-hour, annual, ELT and transponder countdowns, grounding squawks and dispatch locks, is a convenience. Aircraft logbooks, required inspections and airworthiness determinations remain the responsibility of the owner/operator, the pilot in command and qualified maintenance personnel.</li>
          <li><strong>The school is responsible</strong> for compliance with FAA regulations and any other rules that apply to its operation, including training, currency, endorsements and record-keeping.</li>
        </ul>
      </section>

      <section>
        <h2>6. Your data</h2>
        <ul>
          <li>The school owns the data it puts into Flightline. You give us permission to host, process and display it only as needed to provide and support the service.</li>
          <li>You&apos;re responsible for having the right to upload what you upload. This includes any notices to, and permission from, your students and staff, and from a parent or guardian for students under 18, especially for medical certificates and driver&apos;s licenses.</li>
          <li>Review your rates and the charges Flightline calculates. You&apos;re responsible for what you bill your students.</li>
          <li>You can ask for a copy of your school&apos;s data at any time, including for a while after you cancel, as described in our <Link href="/privacy">Privacy Policy</Link>.</li>
        </ul>
      </section>

      <section>
        <h2>7. Acceptable use</h2>
        <p>Don&apos;t:</p>
        <ul>
          <li>use Flightline for anything illegal, or to harass anyone;</li>
          <li>upload malware or content you have no right to share;</li>
          <li>try to access another school&apos;s data, get around security or usage limits, or probe or attack the service;</li>
          <li>resell the service or copy it to build a competing product.</li>
        </ul>
        <p>We may suspend accounts that break these rules or put the service or other schools at risk. Where we reasonably can, we&apos;ll warn you first.</p>
      </section>

      <section>
        <h2>8. Availability and support</h2>
        <p>
          We work to keep Flightline available and reliable, but we can&apos;t promise it will always be uninterrupted or error-free. Maintenance and outages at our providers can happen. Support is by email at {mail}.
        </p>
      </section>

      <section>
        <h2>9. Disclaimers</h2>
        <p>
          Flightline is provided &quot;as is&quot; and &quot;as available.&quot; To the fullest extent the law allows, we disclaim all warranties, express or implied, including merchantability, fitness for a particular purpose and non-infringement. We don&apos;t warrant that weather, maintenance or billing information will be accurate, complete or current.
        </p>
      </section>

      <section>
        <h2>10. Limitation of liability</h2>
        <p>
          To the fullest extent the law allows, Flightline will not be liable for any indirect, incidental, special, consequential or punitive damages, or for lost profits, revenue or data. This includes damages arising from flight operations, aircraft damage, injury, or decisions made using the service. Our total liability for any claim relating to the service is limited to the amount the school paid us in the 12 months before the claim arose.
        </p>
      </section>

      <section>
        <h2>11. Indemnity</h2>
        <p>
          The school will defend and indemnify Flightline against claims by third parties that arise from the school&apos;s flight operations, its data, its charges to students, or its breach of these terms.
        </p>
      </section>

      <section>
        <h2>12. Ending the agreement</h2>
        <p>
          You can cancel anytime, as described in section 3. We may end or suspend an account for non-payment or a serious breach of these terms. Otherwise, we&apos;ll give at least 30 days&apos; notice if we stop offering the service, so you can export your data. Sections that by their nature should continue after the agreement ends will continue, including payment obligations, data, disclaimers, limitation of liability and indemnity.
        </p>
      </section>

      <section>
        <h2>13. Governing law</h2>
        <p>
          These terms are governed by the laws of the State of {LEGAL.state}, without regard to its conflict-of-laws rules. Any dispute will be brought in the state or federal courts located in {LEGAL.state}, and both parties consent to those courts. Before filing a claim, please email us and give us 30 days to try to resolve it informally.
        </p>
      </section>

      <section>
        <h2>14. Changes to these terms</h2>
        <p>
          We may update these terms. If a change is material, we&apos;ll tell school admins by email or in the app at least 30 days before it takes effect. If you keep using Flightline after that, you accept the new terms. If you don&apos;t agree, you can cancel before they take effect.
        </p>
      </section>

      <section>
        <h2>15. Everything else</h2>
        <p>
          These terms and the Privacy Policy are the whole agreement between us about Flightline. If any part is found unenforceable, the rest still applies. If we don&apos;t enforce a right, we haven&apos;t waived it. You may not transfer this agreement without our consent. We may transfer it as part of a sale or reorganization of our business. Questions? Email {mail}.
        </p>
      </section>
    </LegalPage>
  );
}

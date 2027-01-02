import { LegalPageShell, Section, SubHeading, List } from '@/components/legal/LegalPageLayout'

// Versión en inglés de las políticas (/en/politicas). Si cambias las
// políticas en español (page.tsx), cambia también este archivo.
const mail = (
  <a href="mailto:reservaciones@huascaretreats.com" className="text-gold underline underline-offset-2">
    reservaciones@huascaretreats.com
  </a>
)

export default function PoliticasEn() {
  return (
    <LegalPageShell title="Huasca Retreats policies" subtitle="Booking, cancellation and additional services terms.">
      <p className="mt-4 text-xs text-stone">This is a translation for your convenience. If there is any difference, the Spanish version prevails.</p>
      <Section id="cancelacion" title="1. Cancellations and changes">
        <p>
          To request any change or cancellation, email {mail} or message us on WhatsApp with your confirmation code and
          the name of the person who booked.
        </p>
        <List
          items={[
            <>
              <strong className="text-navy-deep">First 24 hours:</strong> from the confirmation of your booking, you can
              cancel or change the date without penalty. If you cancel, only the payment processor fee is charged (3.6% +
              $3 MXN + VAT).
            </>,
            <>
              <strong className="text-navy-deep">Up to 5 business days before arrival:</strong> cancellation carries a
              20% penalty on the booking total for administrative costs. During this period you can also request a date
              change without penalty (subject to availability and the rate in effect for the new date), valid within the
              current year.
            </>,
            <>
              <strong className="text-navy-deep">Less than 5 days before arrival:</strong> no cancellations or date
              changes. No refund.
            </>,
            <>
              <strong className="text-navy-deep">Bookings made on the same day or within the 5 days before the
              stay:</strong> no changes or cancellations. No refund.
            </>,
            <>
              <strong className="text-navy-deep">Offers, discounts or coupons</strong> marked as &ldquo;Non-refundable&rdquo;:
              these cancellation policies do not apply.
            </>,
          ]}
        />
        <p>
          By guaranteeing your booking, you state that you have read, understood and fully accepted this cancellation
          and change policy, which is part of the terms and conditions of the service.
        </p>

        <SubHeading>Paying a pending balance (bookings with a 50% deposit)</SubHeading>
        <p>
          For bookings confirmed with a 50% deposit, the remaining balance must be paid no later than 5 calendar days
          before the arrival date.
        </p>
        <p>
          Before that date, we will send a reminder by WhatsApp or email asking you to pay the pending balance. If the
          balance is not paid 5 calendar days before arrival, Huasca Retreats reserves the right to cancel the booking
          and release the unit, applying the cancellation policy in effect (with no refund of the deposit already paid,
          as stated for cancellations within the 5 days before arrival). If the guest authorized charges to their card
          when booking, Huasca Retreats may charge the remaining balance directly to that card without prior contact, to
          avoid the cancellation.
        </p>
        <p>We recommend paying the balance in advance to secure your stay and avoid automatic cancellation.</p>

        <SubHeading>Cancellation due to the provider or force majeure</SubHeading>
        <p>
          If the cancellation is due to causes attributable to Huasca Retreats (overbooking/double booking, unilateral
          cancellation by the host, property not deliverable in the contracted condition, unannounced closure of the
          unit) or to force majeure beyond both parties’ control (natural disasters, extreme weather, government
          orders), the guest receives a full 100% refund of the amount paid, with no penalty or payment processor fee
          deducted. Huasca Retreats absorbs the payment processor fee.
        </p>
      </Section>

      <Section title="2. Knowledge and acceptance of the booked property">
        <p>
          By confirming your booking, you state that you have reviewed the information published by Huasca Retreats
          about the property — photos, description, location, amenities, capacity and conditions — and accept the
          property as shown and described at the time of booking.
        </p>
        <p>
          Huasca Retreats guarantees that the property delivered faithfully matches what was published. However, the
          guest’s subjective perceptions or expectations that do not represent an actual failure to match the listing —
          for example about size, atmosphere, weather, phone or internet signal, or noises typical of a forested or rural
          area, among others — are not grounds for cancellation, date change or refund, since that information was
          available and accepted by the guest when booking.
        </p>
        <p>
          Any complaint about an actual, verifiable failure to match the listing (for example, the property delivered is
          not the one booked, or lacks an amenity that was expressly offered) must be reported to Huasca Retreats within
          the first 2 hours after arrival, for review and, where applicable, a solution or compensation.
        </p>
      </Section>

      <Section title="3. Refund process">
        <p>All refunds are returned to the same payment method used to guarantee the booking:</p>
        <List
          items={[
            <>
              <strong className="text-navy-deep">Card payment:</strong> the refund is applied automatically to the same
              card within 5 to 10 business days, subject to the issuing bank’s timelines.
            </>,
            <>
              <strong className="text-navy-deep">Bank transfer or deposit:</strong> we will ask for the deposit slip,
              bank details (CLABE, account holder’s name and bank) and an official ID of the person receiving the refund
              and of the person who paid. The refund is applied within 10 business days of receiving the complete
              request.
            </>,
          ]}
        />
      </Section>

      <Section title="4. Booking guarantee">
        <p>
          Every booking must be guaranteed within 24 hours of the request (or by the date indicated by our team) by
          paying 100% of the total by card on the website or through a payment link, or by deposit or transfer. If it is
          not guaranteed, Huasca Retreats is not obliged to honor the booking.
        </p>
        <p>When you pay, send your receipt to {mail} or by WhatsApp.</p>
        <p>For cash payments, the guarantee is validated on the next business day the deposit shows in Huasca Retreats’ bank account.</p>
      </Section>

      <Section title="5. Overbooking">
        <p>
          In case of overbooking, we will offer a property of equal or higher category. If the substitute property has
          a lower value, the difference will be refunded. If no alternative is offered or the guest does not accept it,
          the full amount of the stay will be refunded.
        </p>
      </Section>

      <Section id="privacidad" title="6. Safekeeping and use of your payment method">
        <p>
          Huasca Retreats does not capture, see, store or have access to the full details of your card or payment
          method. The entire payment process is operated by Stripe, our payment processor, certified as a PCI Service
          Provider Level 1 — the highest certification level in the payments industry — and subject to the Payment Card
          Industry Data Security Standard (PCI DSS).
        </p>
        <p>
          Huasca Retreats only receives a tokenized reference to the payment method, generated and stored by Stripe,
          which does not contain the full card number or sensitive authentication data. Both Stripe and Huasca Retreats
          share responsibility for protecting your information under applicable law, including Mexico’s Federal Law on
          the Protection of Personal Data Held by Private Parties and its Regulations.
        </p>
        <p>This payment reference is kept and used only for the specific purposes you expressly authorize when guaranteeing your booking:</p>
        <List
          items={[
            'Charges for additional services or products you request and confirm during your stay.',
            'Charges for damage to the property resulting from negligent use attributable to you or the people under your responsibility.',
          ]}
        />
        <p>
          No other use of your payment method is authorized. Your personal and payment data are not shared, sold or
          transferred to third parties other than Stripe, except when required by a competent authority. You can
          exercise your ARCO rights (Access, Rectification, Cancellation and Opposition) by writing to {mail}. See our
          full Privacy Notice at huascaretreats.com.
        </p>
      </Section>

      <Section title="7. Authorization of charges for extras and property damage">
        <p>
          By guaranteeing your booking, you expressly consent to Huasca Retreats initiating, through the payment
          reference stored by Stripe, one or more later charges on your behalf, under the following specific
          conditions:
        </p>

        <SubHeading>a) When and how often charges are made</SubHeading>
        <p>They are not recurring or scheduled; they only occur when one of the following happens during or at the end of your stay:</p>
        <List
          items={[
            <>
              <strong className="text-navy-deep">Extras ordered:</strong> when you request and confirm an additional
              service (massage, Aperol kit, picnic, decoration, firewood or other) with our team or the host.
            </>,
            <>
              <strong className="text-navy-deep">Property damage:</strong> at the end of your stay, if a defect, breakage
              or loss of furniture/equipment attributable to negligence or misuse by you or your companions is
              documented.
            </>,
          ]}
        />

        <SubHeading>b) How the amount is determined</SubHeading>
        <List
          items={[
            <>
              <strong className="text-navy-deep">Extras:</strong> according to the current price list provided in
              advance.
            </>,
            <>
              <strong className="text-navy-deep">Damage:</strong> according to the actual cost of repair or replacement,
              supported by photo evidence and, where applicable, a quote or receipt from the supplier.
            </>,
          ]}
        />

        <SubHeading>c) Prior notice</SubHeading>
        <p>
          Each charge will be notified to you by WhatsApp or email before it is processed, stating the amount, concept
          and evidence (for damage). You may submit a clarification within 48 hours of the notice, before the charge is
          made.
        </p>

        <SubHeading>d) Scope of consent</SubHeading>
        <p>
          This consent only covers the two cases above. It does not authorize recurring charges, subscriptions or any
          other concept not described in this policy. Once your obligations from the booking are fulfilled, you can ask
          for your saved payment method to be deleted by writing to {mail}.
        </p>
      </Section>
    </LegalPageShell>
  )
}

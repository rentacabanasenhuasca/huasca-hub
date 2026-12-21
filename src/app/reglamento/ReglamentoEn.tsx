import { LegalPageShell, Section, SubHeading, List, Callout } from '@/components/legal/LegalPageLayout'

// Versión en inglés del reglamento (/en/reglamento). Si cambias el
// reglamento en español (page.tsx), cambia también este archivo.
export default function ReglamentoEn() {
  return (
    <LegalPageShell title="House rules" subtitle="Huasca Retreats — conditions for staying at our properties.">
      <p className="mt-4 text-xs text-stone">This is a translation for your convenience. If there is any difference, the Spanish version prevails.</p>
      <Section title="1. Arrival, schedules and access">
        <p>
          <strong className="text-navy-deep">Responsibility:</strong> our service is a vacation rental platform, not a
          hotel. There is no on-site staff during your stay, so all requests or needs must be communicated when you
          book. Responsibility during the stay lies exclusively with the guest, who assumes all obligations related to
          the use and care of the property.
        </p>
        <List
          items={[
            <>
              <strong className="text-navy-deep">Check-in time:</strong> between 3:00 p.m. and 10:00 p.m. at the
              latest. If you will arrive after 10:00 p.m. you must let us know in advance; otherwise, the booking will
              be marked as a no-show and the cabin will be released. When you arrive, you must notify the person in charge, since only guests with a confirmed booking are allowed in.
            </>,
            <>
              <strong className="text-navy-deep">Registration:</strong> most of our spaces have self check-in — make
              sure you understand how to get in before you arrive. At Bosquecielo, the responsible guest must show an
              official ID and the booking email.
            </>,
            <>
              <strong className="text-navy-deep">Maximum capacity:</strong> additional people are not allowed into the
              cabins beyond the stated maximum capacity. Everyone, regardless of age, counts as a guest.
            </>,
            <>
              <strong className="text-navy-deep">Parking:</strong> vehicles must be parked in the spaces designated by
              management.
            </>,
            <>
              <strong className="text-navy-deep">Check-out time:</strong> 10:00 a.m., with a maximum grace period of 60
              minutes.
            </>,
          ]}
        />
      </Section>

      <Section title="2. Early check-in and late check-out">
        <p>
          Check-in time is 3:00 p.m. If you would like to arrive earlier, you must request it in advance, and it will
          be charged depending on availability.
        </p>
        <p>
          Check-out is at 10:00 a.m. If you would like to stay longer, you must request it in advance, and it will be
          charged depending on availability.
        </p>
        <p>If you have not notified us and do not leave the cabin at the stated time, an additional night will be charged.</p>
      </Section>

      <Section title="3. Possible delays in cabin hand-over">
        <p>
          During holiday seasons, long weekends or high-occupancy days, there may be a delay of up to 60 minutes in
          handing over the cabin due to the volume of check-outs and cleaning.
        </p>
        <SubHeading>Compensation offered</SubHeading>
        <List
          items={[
            'If check-in is delayed more than 30 minutes past the official time (after 3:30 p.m.), we offer a welcome courtesy (for example: extra firewood, a bottle of wine or a free late check-out, subject to availability).',
            'If the delay exceeds 60 minutes, in addition to the courtesy you may request a symbolic compensation equal to 5% of the first night’s rate.',
          ]}
        />
        <SubHeading>Limitations</SubHeading>
        <List
          items={[
            'These conditions only apply to delays caused by our operations team (cleaning and logistics).',
            'They do not apply in cases of force majeure (storms, general power outages, road closures, etc.).',
            'The compensation replaces any other claim or refund related to check-in time.',
          ]}
        />
      </Section>

      <Section title="4. Rules for parties and gatherings">
        <SubHeading>a) Prohibited</SubHeading>
        <List
          items={[
            'Events or parties with loud music, professional sound equipment or activities that disturb the neighbors after 11:00 p.m. are not allowed.',
            'Exceeding the number of people allowed at the property (including unregistered guests) is prohibited.',
            'Fireworks, strobe lights or any activity that risks damaging the property are strictly prohibited.',
            'Illegal substances, inappropriate behavior or drinking alcohol in non-designated areas will not be tolerated.',
          ]}
        />
        <SubHeading>b) Special permissions</SubHeading>
        <List
          items={[
            'Small gatherings (maximum 12 people) are allowed as long as quiet hours are respected, the number of occupants on the booking is not exceeded, and no trash is left in the garden, house and/or surroundings (this results in an extra cleaning charge).',
            'For special events, you must request permission at least 7 days in advance, provide details of the event and pay an additional refundable deposit to cover possible damage or extra cleaning.',
          ]}
        />
        <SubHeading>c) Consequences of non-compliance</SubHeading>
        <p>
          Breaking these rules will result in the immediate cancellation of the booking, loss of the deposit and/or
          additional charges for damage or disturbances caused.
        </p>
        <SubHeading>d) Quiet hours</SubHeading>
        <p>Mandatory quiet hours: 11:00 p.m. to 8:00 a.m.</p>
        <SubHeading>e) Notifying neighbors</SubHeading>
        <p>
          If you hold a gathering within the allowed parameters, you must notify management or nearby neighbors in
          advance to avoid inconvenience.
        </p>
      </Section>

      <Section title="5. Rest hours">
        <p>
          Between 11:00 p.m. and 8:00 a.m. the atmosphere must remain quiet. Sound devices and any activity that makes
          disturbing noise are not allowed.
        </p>
      </Section>

      <Section title="6. Acceptance of the space and suitability for the guest’s needs">
        <SubHeading>a) Acceptance of the condition of the space</SubHeading>
        <List
          items={[
            'By entering the space, the guest accepts that the property is in proper, working condition as described in the listing. Any defect or issue must be reported to management within the first 2 hours after check-in.',
            'No refunds or compensation will be given for expectations that do not match the photos or description provided at the time of booking.',
          ]}
        />
        <SubHeading>b) Suitability for your needs</SubHeading>
        <List
          items={[
            'It is the guest’s responsibility to make sure the space meets the specific requirements of their stay before confirming the booking. This includes, but is not limited to, number of rooms, capacity, available services, roads, transportation and restrictions.',
            'Management cannot change the configuration of the property, swap it for another or add services not previously specified.',
          ]}
        />
        <SubHeading>c) Consequences</SubHeading>
        <p>Management is not responsible for inconveniences resulting from the guest choosing an unsuitable property.</p>
      </Section>

      <Section title="7. Insects and local wildlife">
        <p>Our cabins are located in a natural, forested environment in Huasca de Ocampo.</p>
        <p>
          We carry out professional fumigation and keep the facilities clean and protected; however, due to the nature
          of the ecosystem, insects or small animals (for example spiders, ants, moths, etc.) may appear during your
          stay, especially in the rainy season. This is normal in lodging surrounded by forest and does not mean a lack
          of cleanliness or a failure of service.
        </p>
        <SubHeading>Our commitment</SubHeading>
        <List items={['Regular preventive fumigation.', 'Inspection and cleaning before every arrival.']} />
        <SubHeading>Recommendations for guests</SubHeading>
        <List
          items={[
            'Keep doors and windows closed, especially at night.',
            'Don’t leave food uncovered.',
            'Let us know right away if you find wildlife inside the cabin so we can help.',
          ]}
        />
        <p>
          <strong className="text-navy-deep">Important:</strong> the occasional presence of local wildlife is a natural
          part of the experience and is not grounds for a refund or cancellation.
        </p>
      </Section>

      <Section title="8. Pets">
        <p>
          Only cabins marked as pet friendly accept pets. A maximum of one pet over 40 cm (16 in) tall or two under 40
          cm is allowed, as long as common and outdoor areas are kept clean. Some cabins have no pet fee and others
          charge a fee per pet per stay; each cabin’s amount is shown on its page and added to the total when you book.
          Pets are not allowed on beds or sofas; if this happens, an additional cleaning fee of $1,000 MXN will be
          charged. Pets must be on a leash at all times.
        </p>
        <p>
          Pet owners are responsible for covering any damage caused by their pets, as well as medical expenses if a
          pet attacks other guests, staff or pets. The company is not responsible for illnesses, escapes or accidents
          suffered by pets.
        </p>
      </Section>

      <Section title="9. Behavior">
        <p>
          Guests must keep their voices down and avoid behavior that disturbs others. Events such as weddings, school
          gatherings or similar must be approved in advance.
        </p>
        <SubHeading>Prohibited</SubHeading>
        <List
          items={[
            'Taking furniture or bedding outside the cabin.',
            'Smoking indoors.',
            'Leaving campfires, grills or fireplaces unattended. Campfires are only allowed in designated areas.',
            'Drinking excessively or behaving inappropriately.',
            'Throwing cigarette butts or trash in the garden.',
          ]}
        />
        <p>
          Adults must supervise the children in their care, especially on sloped or slippery areas. Management is not
          responsible for accidents within the premises.
        </p>
      </Section>

      <Section title="10. Lost items">
        <p>
          Forgotten items are kept for 30 days. After that, they are donated or recycled. Guests must arrange their
          pick-up; we do not offer a shipping service.
        </p>
      </Section>

      <Section title="11. Disclaimer">
        <p>
          By staying at Huasca Retreats, guests assume the inherent risk of outdoor activities. We are not responsible
          for accidents or injuries within our facilities, including but not limited to falls, slips or any accident
          related to the natural environment, such as insect bites, animal bites or injuries caused by local wildlife.
          We recommend that guests take precautions and stay aware of their surroundings at all times.
        </p>
        <Callout>In an emergency call Huasca Civil Protection: +52 771 169 2728, or 911 from your phone.</Callout>
      </Section>

      <Section title="12. Filming">
        <p>
          Recording videos or taking photos for commercial purposes without authorization is prohibited. There may be
          security cameras in common and outdoor areas, never in private spaces. Most of our properties have self
          check-in.
        </p>
      </Section>
    </LegalPageShell>
  )
}

-- Pagos de Stripe en curso (ver src/lib/stripe-checkout.ts).
--
-- Guarda TODO lo necesario para crear la reserva desde antes de cobrar: así,
-- si el huésped paga y cierra la página, el servidor la puede crear solo.
-- "status" también sirve de candado: quien pasa la fila de pending a
-- processing es el único que crea la reserva (o reembolsa), aunque el
-- navegador, el webhook y la revisión automática lleguen al mismo tiempo.
create table if not exists public.stripe_checkouts (
  payment_intent_id text primary key,
  kind text not null check (kind in ('single', 'group')),
  params jsonb not null,
  cart_id uuid,
  status text not null default 'pending'
    check (status in ('pending', 'processing', 'booked', 'refunded', 'failed', 'canceled')),
  attempts int not null default 0,
  claimed_at timestamptz,
  booking_id uuid references public.bookings(id) on delete set null,
  error text,
  -- Aceptación de reglamento, cancelación y privacidad (hora del servidor).
  policies_accepted_at timestamptz not null,
  policies_version text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists stripe_checkouts_open_idx
  on public.stripe_checkouts (created_at desc)
  where status in ('pending', 'processing');
alter table public.stripe_checkouts enable row level security;
-- Sin políticas públicas: solo el servidor (service role) lee y escribe.

-- La misma aceptación queda en la reserva, como prueba ante una disputa.
-- Vacías en reservas anteriores y en las manuales.
alter table public.bookings
  add column if not exists policies_accepted_at timestamptz,
  add column if not exists policies_version text;

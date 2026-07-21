import {
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core'

// ============================================================================
// restaurants
// ============================================================================
export const restaurants = sqliteTable('restaurants', {
  id: text('id').primaryKey(),
  // Link to Supabase auth.users.id (nullable: pre-onboarding rows from seed)
  authUserId: text('auth_user_id'),
  name: text('name').notNull(),
  legalName: text('legal_name'), // razão social
  cnpj: text('cnpj'),
  city: text('city').notNull(),
  neighborhood: text('neighborhood'),
  description: text('description'),
  avatarUrl: text('avatar_url'),
  coverUrl: text('cover_url'),
  phone: text('phone'),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull(),
})

// ============================================================================
// freelancers
// ============================================================================
export const freelancers = sqliteTable('freelancers', {
  id: text('id').primaryKey(),
  // Link to Supabase auth.users.id (nullable: pre-onboarding rows from seed)
  authUserId: text('auth_user_id'),
  name: text('name').notNull(),
  cpf: text('cpf'),
  phone: text('phone'),
  city: text('city'),
  neighborhood: text('neighborhood'),
  bio: text('bio'),
  avatarUrl: text('avatar_url'),
  rating: integer('rating').notNull().default(0), // 0-50 (4.8 -> 48)
  reliability: integer('reliability').notNull().default(100), // 0-100
  roles: text('roles'), // JSON array: ["Salão", "Cozinha", "Bar"]
  badges: text('badges'), // JSON array: ["Top 10%", "Pontual"]
  shiftsCompleted: integer('shifts_completed').notNull().default(0),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull(),
})

// ============================================================================
// shifts (vagas/turnos)
// ============================================================================
export const shifts = sqliteTable('shifts', {
  id: text('id').primaryKey(),
  restaurantId: text('restaurant_id').notNull(),
  title: text('title').notNull(),
  description: text('description'),
  role: text('role').notNull().default('Salão'), // Salão, Cozinha, Bar, Caixa, Host(ess)
  neighborhood: text('neighborhood').notNull(),
  address: text('address'),
  startsAt: integer('starts_at', { mode: 'timestamp' }).notNull(),
  endsAt: integer('ends_at', { mode: 'timestamp' }).notNull(),
  headcount: integer('headcount').notNull(),
  filled: integer('filled').notNull().default(0),
  // Valor da taxa/hora em centavos (BRL). 0 = "a combinar".
  payRateCents: integer('pay_rate_cents').notNull().default(0),
  bonusCents: integer('bonus_cents').notNull().default(0),
  requirements: text('requirements'), // JSON: ["Uniforme preto", "Pontualidade"]
  dressCode: text('dress_code'),
  // open | in_progress | completed | cancelled
  status: text('status').notNull().default('open'),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull(),
})

// ============================================================================
// applications (freelancer -> shift candidature)
// ============================================================================
export const applications = sqliteTable(
  'applications',
  {
    id: text('id').primaryKey(),
    shiftId: text('shift_id').notNull(),
    freelancerId: text('freelancer_id').notNull(),
    // pending | accepted | rejected | withdrawn | hired
    status: text('status').notNull().default('pending'),
    message: text('message'), // freelancer's pitch (optional)
    decidedAt: integer('decided_at', { mode: 'timestamp' }),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull(),
  },
  (t) => ({
    uniq: uniqueIndex('applications_shift_freelancer_uniq').on(
      t.shiftId,
      t.freelancerId,
    ),
  }),
)

// ============================================================================
// shift_events (audit log for shift lifecycle)
// ============================================================================
export const shiftEvents = sqliteTable('shift_events', {
  id: text('id').primaryKey(),
  shiftId: text('shift_id').notNull(),
  freelancerId: text('freelancer_id').notNull(),
  // check_in | check_out | no_show | completion_confirmed | cancelled
  type: text('type').notNull(),
  at: integer('at', { mode: 'timestamp' }).notNull(),
  lat: integer('lat', { mode: 'number' }), // store as float; SQLite doesn't have real mode in some drivers
  lng: integer('lng', { mode: 'number' }),
  photoUrl: text('photo_url'),
  notes: text('notes'),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
})

// ============================================================================
// payments (confirmação dupla: restaurante marca como pago, freelancer confirma recebimento)
// ============================================================================
export const payments = sqliteTable('payments', {
  id: text('id').primaryKey(),
  shiftId: text('shift_id').notNull(),
  freelancerId: text('freelancer_id').notNull(),
  restaurantId: text('restaurant_id').notNull(),
  amountCents: integer('amount_cents').notNull(),
  bonusCents: integer('bonus_cents').notNull().default(0),
  currency: text('currency').notNull().default('BRL'),
  // pix | cash | other
  method: text('method').notNull().default('pix'),
  // pending_freelancer -> pending_restaurant -> confirmed | disputed
  // Step 1: freelancer marca "recebi"  -> status = pending_restaurant
  // Step 2: restaurante confirma       -> status = confirmed
  // (ou: restaurante marca primeiro    -> status = pending_freelancer, etc)
  status: text('status').notNull().default('pending_freelancer'),
  markedPaidByRestaurantAt: integer('marked_paid_by_restaurant_at', {
    mode: 'timestamp',
  }),
  confirmedByFreelancerAt: integer('confirmed_by_freelancer_at', {
    mode: 'timestamp',
  }),
  disputedAt: integer('disputed_at', { mode: 'timestamp' }),
  disputeReason: text('dispute_reason'),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull(),
})

// ============================================================================
// reviews (avaliação mútua freelancer <-> restaurante)
// ============================================================================
export const reviews = sqliteTable(
  'reviews',
  {
    id: text('id').primaryKey(),
    shiftId: text('shift_id').notNull(),
    reviewerId: text('reviewer_id').notNull(),
    revieweeId: text('reviewee_id').notNull(),
    reviewerType: text('reviewer_type').notNull(), // freelancer | restaurant
    rating: integer('rating').notNull(), // 1-5
    comment: text('comment'),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
  },
  (t) => ({
    uniq: uniqueIndex('reviews_shift_reviewer_uniq').on(
      t.shiftId,
      t.reviewerId,
    ),
  }),
)

// ============================================================================
// favorites (restaurant -> freelancer)
// ============================================================================
export const favorites = sqliteTable(
  'favorites',
  {
    id: text('id').primaryKey(),
    restaurantId: text('restaurant_id').notNull(),
    freelancerId: text('freelancer_id').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
  },
  (t) => ({
    uniq: uniqueIndex('favorites_restaurant_freelancer_uniq').on(
      t.restaurantId,
      t.freelancerId,
    ),
  }),
)

// ============================================================================
// invites (restaurant -> freelancer invite to apply, sentido inverso de application)
// ============================================================================
export const invites = sqliteTable(
  'invites',
  {
    id: text('id').primaryKey(),
    shiftId: text('shift_id').notNull(),
    restaurantId: text('restaurant_id').notNull(),
    freelancerId: text('freelancer_id').notNull(),
    // sent | accepted | declined | expired
    status: text('status').notNull().default('sent'),
    expiresAt: integer('expires_at', { mode: 'timestamp' }).notNull(),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
  },
  (t) => ({
    uniq: uniqueIndex('invites_shift_freelancer_uniq').on(
      t.shiftId,
      t.freelancerId,
    ),
  }),
)

// ============================================================================
// messages (chat simples por turno - negociacao modelo C)
// ============================================================================
export const messages = sqliteTable('messages', {
  id: text('id').primaryKey(),
  shiftId: text('shift_id').notNull(),
  senderId: text('sender_id').notNull(), // auth_user_id
  senderType: text('sender_type').notNull(), // freelancer | restaurant
  body: text('body').notNull(),
  readAt: integer('read_at', { mode: 'timestamp' }),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
})

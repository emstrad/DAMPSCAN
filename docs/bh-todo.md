# BH Damp Survey: still to do

BH is a separate, referral fee business. Get it up and running first; these come once the accounts exist
(the owner, 20 Dec 2026). Tick each off here when it is done.

## Money kept apart from ATi and DampScan
- [ ] Open BH's own bank account.
- [ ] Open BH's own Stripe account, paying out to BH's bank account. Then: BH card payments taken on
      BH's key (a `STRIPE_SECRET_KEY_BH` beside the company's), so BH money never lands in the company's
      Stripe or Tide.
- [ ] BH's own bank details for transfers on its customers' pages (today they show the company's Tide).
- [ ] Scott's and Tom's own bank accounts for their BH halves, apart from ATi and DampScan.
- [ ] Stripe Connect switched on in BH's Stripe account, then `BH_PAYOUTS=on` in Vercel, so surveyors'
      fees go straight to them the moment a customer pays in full (the Payouts tab shows it all).
- [ ] How the referral fee business splits and is booked, with the accountant.

## Recruiting
- [ ] A demo option for applicants: a call first, then a walk-through of the system with them (behind the
      scenes, before any rate is shared).
- [ ] The first Bournemouth surveyor: Give them a login on their applicant's card (Recruits), then on their
      staff card tick the Bournemouth patch and add their home postcode. They set their hours and Stripe from
      My account. BH's form offers times from then on.
- [ ] When an area on the Recruits page has a surveyor and no site yet, open a site there with
      `npm run new-company` (docs/new-company.md).

## Set-up already asked for
- [ ] bhdampsurvey.co.uk and dampsurveyorjobs.co.uk added in Vercel, DNS pointed.
- [ ] `TWILIO_FROM_BH` = `BH Damp` in Vercel.
- [ ] FormSubmit activated for bhdampsurvey.co.uk (the first enquiry sends a confirm link).
- [ ] BH's Google Business Profile, then `REVIEW_URL_BH`.
- [ ] BH's own email address (the backup enquiry copy goes to DampScan's until then).

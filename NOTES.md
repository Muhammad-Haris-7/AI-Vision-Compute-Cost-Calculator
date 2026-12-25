# Decisions made while building

These are places where the specification (sections in brackets) was unclear or did not add up.
Please agree or change each one.

1. S6 (19): High street Entrance and Counter need capacity 6 normal / 12 peak (Aisle and Outdoor 4 / 8)
   to give the expected 2 devices per store.
2. S6 (19): Kiosks need a typed internet price at 10 Mbps (Rs 3,549), otherwise cloud is "Needs input".
3. S1 (19, 12): S1 lists only notes and WN-21, but the trigger table also requires WN-25 (no UPS).
   The program follows the trigger table.
4. Savings tie (11): "lower ID wins" would pick L5, but the S6 example expects L10. L10 wins the tie,
   because it changes less.
5. Hybrid crop upload (19): the "6.9 Mbps" in S6 is the normal-hours rate. The program sizes the link
   at the peak rate.
6. Values I had to choose: assumed capacity 5; capacities shown 2, 5, 10; a yearly price change for
   "services" (internet, backup, support).
7. Savings L1 and L2 (spot and reserved) cannot be combined.
8. Catalog prices say "tax included: not recorded", because no source states it.
9. Hybrid and on-premises cost the same when no use case has a heavy step. The screen says so.

## Not tested

- MongoDB against a real server.
- The assistant with a real provider (tested with a stand-in).
- The automatic exchange-rate download from the real service.
- Firefox and Edge (tested in Chrome only).

## Section-by-section check against the specification (25 December 2026)

Gaps found were fixed: missing inputs on screen (device choice, power figure, face detection mode,
central sites, assumption changes, stored quality and storage limits, quote quantity, events fields),
quality fixes, option detail contents, report contents, price comparison between versions.
New camera roles now start with face detection ticked, because level 1 is the default (4.3 rule 8).

Still not done, on purpose:
- AWS spot 30-day average and weekly AWS price refresh: they need an AWS key (spec 6.2 says later).
- "Existing cameras can be reused = no" only shows a notice. The spec gives no camera price or formula.
- The limit of 200 stores, 50 groups was timed on the test machine: recalculation 0.3 s, savings under 3 s.

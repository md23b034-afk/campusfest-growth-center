# Submission: CampusFest 2025 Growth Center (Challenge A: Attendee Growth)

**Submitted by:** Kedar Dhepe

| Item | Where |
|---|---|
| 3-slide strategy PDF | `Kedar_Dhepe_CampusFest_Growth_Center.pdf` |
| Working product (live) | https://campusfest-growth-center-8735.vercel.app/ |
| Source code | https://github.com/md23b034-afk/campusfest-growth-center |
| README (research, assumptions, calculations, setup, limits) | `README.md` in the repository |

## Two-minute tour for a reviewer
1. Open the live link. The **briefing card** shows the situation as of 31 March and the recommended actions.
2. Drag the **timeline slider** or use "Jump to..." and watch every number change. On 11 April there are 0 visitors; on 12 April, 1,430; at 20 April, 2,050.
3. **Campaigns** tab: pick Paid Social or Creator Partners to see spend share vs visitor share, show-up and opt-out.
4. **Plan and data** tab: change the visitor goal or a spend row, return to Overview and see the numbers and briefing update. **Reset data** restores the original.
5. **Analyst** (right panel), try:
   - "As of 31 March, which campaign should I stop?" (names Creator Partners and shows the data used)
   - "What was ticket revenue?" (says the data cannot answer)
   - "Did Paid Social cause the attendance?" (association only, no causal claim)
6. Press **Confirm** on a proposed task or budget move to see it saved in **Tasks** or **Plan and data**.

## What the data shows (CampusFest 2025, end of data)
2,050 verified external visitors against a goal of 2,200. Paid Social and Creator Partners took 55% of spend for 25% of visitors, with about 50% show-up against 75 to 86% for the other campaigns.

## Honest notes
- Per-campaign budget caps, the show-up rate before the event, the stretch cost assumptions and the city scores are my assumptions and are labelled as such.
- Bengaluru is my choice: the dataset does not name a city.
- Attribution is first-touch. Registrations and check-ins are read-only; targets, caps, ledger rows and tasks are editable.

## Before you submit (checklist)
- [ ] Open the live link in a private window. The dashboard loads with no errors.
- [ ] Ask the two analyst questions above on the live link.
- [ ] Click through Overview, Campaigns, Plan and data, Tasks.
- [ ] The repository has no `.env` and no API key anywhere (search the repo for `AIza`).
- [ ] The PDF has your name on slide 1 and exactly 3 pages.

## Update the repository with this version
```bash
cd campusfest-growth-center        # your local project folder
# copy the new files over the old ones (keep your own .env and .git)
git add .
git commit -m "UX polish, briefing, model fallback, updated docs"
git push origin main
```
Vercel redeploys on every push. If you had to change the Gemini model name to make it work, either keep that change or set `GEMINI_MODEL` in Vercel to the model that worked: the new code also tries several models automatically.

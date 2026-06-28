# Synthora (Full-Stack Developer Track) — Implementation Checklist

## Routing + UI State Machine
- [ ] Add real routes: `/`, `/interview`, `/disqualified`, `/complete` (react-router-dom)
- [ ] Remove/replace internal `view` state with route-driven rendering
- [ ] Redirect to `/disqualified` immediately on 2nd proctoring violation

## Phase 1 Landing — Domain Selection
- [ ] Implement horizontal/track-style selector + highlighted Full-Stack Developer card
- [ ] Pass selected role into `socket.emit('start_interview', { role })`

## Proctoring / Anti-Cheating Restraints
- [ ] Strengthen strict CSS variables + apply secure sandbox class during interview
- [ ] Disable selection/highlight/copy/paste hotkeys more comprehensively

## Interview Console UI
- [ ] Ensure metric tabs match spec + triangle indicator accent
- [ ] Ensure waveform + caption behavior matches speech synthesis `onend`

## Backend Multi-Agent Trap Pillar Override
- [ ] Add `trapPillarOverride` to session store
- [ ] Map trapped keywords → pillar, apply override for exactly 1 next question
- [ ] Ensure trap follow-up remains targeted and subsequent sequencing resumes

## Backend SPA route fallback
- [ ] Update Express to serve `index.html` for `/interview`, `/disqualified`, `/complete`

## Verification
- [ ] Run `npm run dev` and test: fullscreen enforcement, warnings, disqualification redirect
- [ ] Test trap keyword path override changes next-question pillar context


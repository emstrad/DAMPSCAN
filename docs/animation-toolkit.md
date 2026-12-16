# Animation and visual toolkit

Approved options, NOT an install list (the owner, 16 Dec 2026). Every project
can see the whole list; a build adds only what its feature needs. Installing
all of them would mean several animation engines doing the same job, slower
pages and movement that does not match.

## The rules

```text
Animation and visual toolkit: approved options, NOT an install list.

- Install a library only when the feature you are building needs it.
- Default to Motion for all UI animation. Do not add a second
  animation engine to a page without a clear reason.
- Amicro and uselayouts: copy in single components only, then
  restyle them to our brand.
- Konva: interactive drawing, floor plans and photo markup.
- Remotion, Motion Canvas, Manim: keep in a separate video project,
  never in the web app bundle.
- beUI Native: React Native apps only, never Next.js.
- Lazy-load Konva, Lottie, Two.js and Lume.
- Respect prefers-reduced-motion and test on a mid-range phone.
- Check the licence and recent activity before installing.
- In the PR, say which library you added and why.
```

## In this repo

This repo is plain DOM with no framework and no build step (see CLAUDE.md), so:

- `public/assets/motion.css` comes first. Most motion here is a CSS
  transition and belongs there, short (under 300 ms).
- When a page needs motion CSS cannot do, use Motion's plain JavaScript
  `animate()`, not its React components.
- Amicro, uselayouts and beUI Native are React or React Native, so they do
  not fit here. Borrow an idea from them, never the component.
- A library is loaded on the page that needs it, from an allowed CDN with an
  exact version, only when it is used (as pdf.js is in `public/assets/viewer.js`).
- Konva is the pick for marking up a floor plan or a photo.

## The list

**Ready-made components**

- **Amicro:** React hover effects, text reveals, magnetic buttons and card
  carousels, all running on Motion. https://github.com/Subhan-code/Amicro--Micro-transitions-
- **uselayouts:** more animated React pieces, styled with Tailwind and made to
  sit alongside shadcn/ui. https://github.com/iurvish/uselayouts
- **beUI Native:** around 37 phone app components, including inputs, tabs,
  menus and AI chat. Needs React Native, so not for websites; very new.
  https://github.com/starc007/beui-native

**Website animation**

- **Motion:** the main animation engine, for page changes, gestures and layout
  movement. https://github.com/motiondivision/motion
- **Anime.js:** timelines, SVG drawing and staggered effects in plain
  JavaScript. https://github.com/juliangarnier/anime
- **Ola:** eases a number smoothly from one value to another, such as a
  counter. https://github.com/franciscop/ola
- **Shifty:** a small engine for moving values between two points.
  https://github.com/jeremyckahn/shifty
- **TweenJS:** an older equivalent, mainly for CreateJS canvas work.
  https://github.com/CreateJS/TweenJS
- **lottie-web:** plays animations exported from After Effects.
  https://github.com/airbnb/lottie-web

**Drawing and 3D**

- **Konva:** interactive canvas with draggable, editable shapes, such as pins
  on a floor plan. https://github.com/konvajs/konva
- **Two.js:** 2D shapes drawn in SVG, canvas or WebGL.
  https://github.com/jonobr1/two.js
- **Lume:** 2D and 3D scenes built from HTML elements.
  https://github.com/lume/lume

**Video and GIFs**

- **Remotion skills:** teaches coding agents how to build Remotion videos well.
  Guidance only; Remotion itself is a separate install.
  https://github.com/remotion-dev/skills
- **Motion Canvas:** explainer animations written in TypeScript and timed to a
  voice-over. https://github.com/motion-canvas/motion-canvas
- **Manim:** maths and diagram explainer videos, written in Python.
  https://github.com/ManimCommunity/manim
- **gifenc:** turns frames into GIFs, in the browser or Node.
  https://github.com/mattdesl/gifenc

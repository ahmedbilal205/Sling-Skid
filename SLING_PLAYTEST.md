# Sling Skid core loop playtest

## What held my attention in Sling Drift

I played the opening, drove into a miss, retried, and tried a different hold. The first session stopped at an anchor and showed the hold gesture in context. The course used a high-contrast car, inside pivots, a visible center band, tire traces, and large corner numbers in the road. After a miss, the screen showed the wreck, a single number, and Retry. On another attempt I reached the third numbered bend. [Sling Drift browser game](https://slingdrift.com/)

The real draw was the short loop between an input and its result. Each corner set up one question, the tether committed me to an arc, and releasing sent me toward the next question. The bend number gave me small, comparable wins even in short runs. The site describes a larger payoff for three perfect turns in a row. I observed the opening and retry loop directly. The three-turn reward comes from the site's description. [Sling Drift gameplay and Fever Mode](https://slingdrift.com/)

## What Sling Skid needed

| Observation | Effect on a run | Change |
| --- | --- | --- |
| I earned a Good turn at 65 m on the old seed 42 attempt and still ran out of road. The grade mostly described the arc I had just left. | I had little sense of how close I was to a rewarding launch, and the grade was a poor predictor of what happened next. | Keep the bend grade. A slingshot checks the rest of the bend and where the coast reaches the next entry. The road shows the actual release heading. |
| A straight took nearly two seconds before each first approach, and there was often another interval after a bend before the next input. | Short runs had more setup than payoff. | Bring the first decision forward and shorten ordinary links. Keep the longer sixth-bend recovery and the full seeded opening mix. |
| The old launch added 8% speed for up to 0.6 seconds. The score was already moving between actions. | A well-timed release felt too similar to an ordinary one. | Give one launch a 16% kick and show bend count as the first measure of progress. Three consecutive launches produce a distinct Overdrive. |
| Points, gains, and notices could be visible before I had completed a bend. | The result of the next action competed with long-term progress for attention. | Give the run a three-step meter and a near-term goal. After launch two, the game calls out the one launch left. Other goals remain in results and Garage. |
| Holding early could start the car turning before it reached the bend. | Learning to pull was partly about avoiding an unseen penalty for anticipating a move. | Holding queues the catch at the painted entry. The player still decides when to drop the cable. A late hold, a coast, and a permanent hold have clear consequences. |

## Hook and tuning

One charged exit kicks the car forward. Two consecutive exits put Overdrive one turn away. A third kicks the car to 26% over pace for up to 1.15 seconds, with a gold trail, stronger suspension recoil, and a layered accent from the existing recorded bank. The next streak starts at zero. A missed launch also resets the meter, even when the car survives the bend.

The third launch earns its payoff at roughly 9.6 seconds on seed 42 and 10.3 seconds on seed 7 with centered test inputs. Ordinary grade, chain multiplier and best score still give an ongoing objective after the early payoff. Retry reaches a new seeded road immediately. The secondary replay action keeps the course and shows the previous distance.

The input probe first used a release cue based on staying anywhere inside the following straight. Releasing immediately on that cue often left the car near the edge at the next entry. The chosen version reserves room on arrival and allows a brief in-motion release past the exit. Releasing 0.12 seconds after the cue reached at least one Overdrive on all 100 probed seeds within the first 18 bends with that repeatable input policy. Some of those runs crashed after earning it. A second six-bend probe adds a fixed delay after cyan and releases if the cue expires first. At 150 ms, 96 of 100 seeds earned Overdrive before the sixth bend ended and all 100 survived the stretch. At 217 ms, 27 earned Overdrive and 97 survived. This input policy measures the gap between driving through and keeping the streak alive.

## Browser run on the exported build

I reproduced the full streak with three pointer holds on seed 42 in landscape and at 390 × 844. The meter showed one launch and then two. The second reward showed “One more for Overdrive.” At the third release the HUD showed 82 km/h and Overdrive, and the run finished with three Perfect turns, three slingshots, and one Overdrive. I retried into a fresh seeded course and saw the saved three-bend target from the first frame. TypeScript, lint, the regression suite, and the web, Android, and iOS production exports passed.

## The beat after the first Overdrive

In the old build, the trip from the fourth exit to the fifth entry averaged 1.31 seconds over 100 seeded runs with the same centered inputs. The boost had already cut out by the next turn. That made the first fresh launch after Overdrive feel like the start of another identical cycle.

Every six-bend stretch now has a quick switch between bends four and five. The next bend turns the other way. The link averages 0.60 seconds with the same inputs, and the launch from the first bend carries through the short straight. An early press queues the next anchor during this connector. Both launches earn a Linked Launch bonus and a 22% burst for up to 0.85 seconds. The pair still builds the normal Overdrive meter.

At 150 ms after cyan, the input probe linked 79 of 100 pairs and reached bend six on all 100 roads. At 217 ms, it linked 43 pairs and reached the end of bend six on 97 roads. In Chrome I cleared both bends with four launches on my first timed attempt, then earned the link after changing the second release. The linked run showed two bars of Overdrive and a reason to go for bend six immediately. At phone size I reproduced the link and completed bend six, where my release missed the second Overdrive.

## A choice on the recovery straight

The sixth bend now has a gold catch mark three metres past the ordinary grip point. Waiting for it puts the car on a wider line. A verified launch that crosses the painted lane on the straight awards 100 base points at the current multiplier and extends the burst by up to 0.4 seconds. Taking the ordinary catch and centre exit remains available. The lane gives the longer straight a payoff and lets the player choose whether to take a risk with a good streak running.

With the usual centre-line inputs, the probe cleared eight bends on all 100 seeds and scored zero Gold Lines. Changing only bend six to a catch two, three or four metres into the bend and releasing when aimed at the gold lane earned the bonus on all 100 seeds at each distance. Catching five metres in earned it on 43. These scripted runs measure the catch tolerance. Player interest still needs a playtest.

I landed the Gold Line on road 42 in the production web build with pointer holds. It awarded 200 at ×2 while the car was in Overdrive, and the results showed one Gold Line. At 390 × 844 the result and the Retry button remained visible. Retry returned immediately to driving on a fresh road.

## Three catches in the second stretch

The second Quick Switch used to repeat the exact same two-catch structure as the first. Bends ten through twelve now alternate around two short connectors. With centred inputs, those connectors average 0.58 and 0.55 seconds across 100 roads. A complete Triple Link earns Overdrive and 150 base bonus points on the last release. The long straight that follows gives that launch room to run.

The first prototype put the hardest timing on the third release. With the first nine bends held constant and a 150 ms release delay after cyan, 100 simulated runs cleared the sequence and zero earned Triple Link. A wider last arc, with the sharp and sweeping profiles assigned to the first two positions, raised the rate to 96 of 100. At 170 ms, 93 cleared the sequence and 29 linked it. All 100 centred runs reached bend thirteen and earned the link. The wheel collision geometry and safe-arrival check are the same throughout the run.

The web build's seeded development replay crossed the sequence on road 42 at desktop size and on road 7 at 390 × 844. The final turn showed “Triple Link +3200” with Overdrive active at ×8, and the visible speed reached 106 and 108 km/h respectively. These runs verify the event and its presentation with scripted driving inputs.

## Make the launch feel faster

In the previous build, widening the camera on launch made near-road details move about 2–3% less across the screen on portrait runs at the same driving speed. Tall swings also spent more screen space on an anchor that had already released. The revised camera travels closer to the car as the boost comes on, with a smaller move at the Mill Farm reveal. Short cables still fit in the landscape frame. Long cables lead offscreen so the car and the moving road stay prominent.

Across the same inputs on roads 7 and 42, median projected shoulder motion in the first half-second of Overdrive rose 23% at 390 × 844 and 45–60% at 1280 × 720. These measurements compare the rendered perspectives at identical simulation speeds. The engine recordings now rise and settle with the actual speed gain, while music follows the sustained driving pace. Reduced motion uses the regular camera.

On road 42, three pointer holds earned Overdrive at desktop and phone size. The revised phone build showed the same 83 km/h and 1,000-point payoff at the sampled frame in both motion modes. With motion enabled, the chase move and golden trails made the launch fill more of the screen. The reduced-motion run showed the award as a static card. The card had the screen to itself in both runs. Pitch response passed the audio controller tests. A listening playtest is still needed to judge phone speakers and headphones.

## Saving a run after a missed release

I tested releasing 70% of the way through bend four on 100 roads. Coasting after the miss cleared bend five on 17. Regrabbing after 240 ms cleared bend five on all 100. At 360 ms, a regrip saved 89. At 480 ms, it saved 42. These are simulated input delays. The save comes from restoring the player’s pull on the cable while the car still has asphalt to work with. It earns the slingshot only if the new release meets the same launch conditions.

The timing test also exposed an input race. After clearing the bend, a rapid release and press between two simulation steps could clear the outgoing launch and pull on the old winch. A fresh press on the straight now waits for the next anchor. The outgoing result is committed on the next wheel-checked step. A regrip while the car is still going wide inside a bend gets a stronger cable catch and suspension response, and the practice road offers one contextual hint.

In the production web build, I let go early on bend four of road 42 and regripped about 250 ms later. The car made it through bend five and earned a slingshot there. I repeated the mouse inputs in the 390 × 844 view. On the matched desktop run without the regrip, the same release and next catch ended with a wheel crossing on bend five.

## Let a fast exit disturb the countryside

The first fast exit has an effect in the world as well as on the car. Three swallows perch on a fence after bend three and lift in succession as the car approaches at about 74 km/h or faster. The first bird leaves at the head of the flock and the others follow along the verge. Their bodies and separate wing meshes are built in Blender. Gate tags and shop signs now swing in proportion to how close and fast the car passes them. Pause holds the current pose. Reduced motion keeps the flock perched and the signs still.

With the same driving inputs on 100 roads, the wake triggered on every Overdrive pass. The flock stayed perched when the third launch was canceled and in the reduced-motion comparison. The first phone-size version spent most of the takeoff outside the frame. A perch farther down the fence and more forward flight brought the birds into view during the road 42 browser run.

The final desktop build showed all three birds in flight alongside a road 42 Overdrive at 83 km/h. A second mouse run changed the third release and passed the same fence at 66 km/h, with the birds perched and the bend still graded Perfect.

## Put a fresh run one action away

At the end of a run, the old card gave points the largest type and gave same-road replay more button space than Retry. The revised card leads with completed bends. Finishing within two bends of a new personal record gives the player a concrete target. Retry fills the bottom row from the first crash frame. Details holds the breakdown, mastery objective, and optional replay. Space also starts a fresh road on web while the results have no focused control.

The score begins counting up during the crash. The short first card leaves room for the wreck and the wheel that crossed. When the car settles, the full summary opens above the same Retry button. The results camera moves the wreck and contact marker up on portrait screens and left on compact landscape screens.

On the 320 × 568 web view, the wheel marker and wreck stayed above the card as the score counted from 22 to 34. Retry stayed on the same row. Space started a fresh drive during the crash, observed in 174 ms. Pressing Space on the focused Run details control opened the details. At 844 × 390, the wreck and marker fit to the left of the results card, and a pointer Retry returned to driving in 193 ms. Both figures include the browser observation time.

## Vary the first pair between fresh roads

The first Quick Switch used to ask for the same change of direction regardless of road. Some roads now put the fourth and fifth anchors on the same side. The longer gap leaves enough time to let go, coast, and press again. The second bend keeps at least 41° of sweep so it feels like a second catch. Both launches still build toward one Overdrive.

The same-side pair appeared on 45 of 100 seeded roads. Its gap averaged 0.69 seconds with centred inputs. The 55 opposite pairs averaged 0.60 seconds. All 45 same-side pairs could be linked with the usual two releases. Keeping the first cable held cleared none. With a fixed 217 ms delay after alignment, 42 of the 45 earned Linked Launch and all 45 cleared the following bend. The first three bends used the same centred inputs in every comparison.

On road 2 in the browser, releasing early on bend five earned a Perfect turn. Holding roughly 60 ms longer on the next attempt earned Linked Launch at 90 km/h and left one launch to go for Overdrive. I reproduced the linked payoff in the 390 × 844 view.

## Carry launch speed into the next swing

The short connector used to take the car back to normal pace at the instant of the second catch. The new handoff keeps the earned speed across the connector and blends it away over roughly 0.3 seconds inside the next bend. The car covers more road while the second cable is coming under tension. The camera, trails and engine follow the actual speed gain and fade as it falls away.

On 100 centred runs, mean speed at the first linked catch rose from 71.2 to 82.2 km/h. The mean drop on the first caught step fell from 3.1 to 0.3 km/h. All 100 reached the end of bend six. Holding the old winch across the connector still failed on every road. On road 2 in the browser, a short press into the second catch showed 76 km/h and then 71 km/h after the taper. The subsequent full inputs earned Linked Launch at 90 km/h in desktop and phone-size views.

## Let the crash show what the car did

The old aftermath drew two fixed-width tracks even when the car hopped or tipped. The wreck now samples the actual four wheel positions at 120 Hz. A tyre leaves a separate mark while it is near the ground and moving. The first spray starts at the crossing wheel and points along the departure. Later dust comes from the scuffs. The finished tyre traces stay visible with the crossing marker.

I reproduced a glancing departure on road 42 with the production build. The car left tracks off the asphalt and settled against the fence. On the seeded road 7 development replay, I stopped the input after bend five and coasted into the sixth-bend strike. I saw the post and rails break, the car settle on its side, and the marks stop before the settled pose. The hard wreck and wheel marker fit above Retry at 390 × 844. The corresponding simulation fixture produced the same marks at 30, 60, and 120 FPS.

## Give Elm Vale an arrival

Previously, all 100 sampled village approaches had a nameboard, but only 21 placed a shop at the entrance and none paired it with another building. The clock, striped shop and workshop now share the same side of the first village exit. Both buildings stay in Low detail. The paired plot survived all 100 sampled roads and remained stable when the streamed window advanced. The new clock is part of the editable Blender roadside library.

## Keep the winch in the portrait view

The close camera used to leave the physical anchor beyond the edge of a 390 × 844 screen, even on the first drive. The camera now anticipates the catch and looks across the cable from outside the bend. During a quick switch it limits how fast the view turns and keeps the car in place on screen. The darker edge marker follows the incoming winch when it briefly leaves the frame.

The opening catch showed the station and cable in the exported browser build at 390 × 844 on road 7 and 320 × 568 on road 42. On the second run I also saw the cable turn cyan before release. The regression test follows both roads for twelve bends at phone, tablet and desktop sizes. It checks the physical winch once the swing is underway, the car's projected size and the farmstead reveal.

## Change the opening rhythm on fresh roads

In three fresh browser runs, the opening catch and release felt similar even when the first bend changed. The first short handoff always came after bend four. The course now puts it between bends two and three when the third bend draws a sweeper or sharp profile. It comes after bend four on the remaining roads. The first bend still uses the same full profile bag.

Of 100 sampled roads, 65 got the early switch. With centered inputs on those same roads, the gap between completing bend two and taking hold on bend three fell from 1.42 to 0.65 seconds. The first Overdrive arrived 0.67 seconds sooner on average. All 100 centered runs reached bend six. With a 150 ms reaction delay after alignment, 53 of the 65 early-switch roads earned Overdrive on bend three. All 65 still cleared bend six. At 217 ms, 19 earned it and all 65 cleared the stretch. The shorter gap changes the catch cadence while leaving a path through the turns when a player misses the bonus.

In the exported browser build at 390 × 844, I played three pointer holds on road 0 and carried the second launch into the third catch. The first Overdrive showed the combined Linked Launch payoff of 1,300 points at ×4. The matching road 42 playtest showed the ordinary 1,000-point Overdrive at the third exit. Both showed 83 km/h at the observed frame.

## Give centred launches a stronger kick

On road 42, releasing as cyan appeared aimed about 1.94 m off-centre at the next bend. Another 133 ms on the cable aimed 0.06 m off-centre. Both turns earned Perfect and 500 points. The old fixed 16% boost gave both releases the same kick.

The ordinary slingshot now builds from 16% to 21% above pace as the release aims closer to the centre of the next entry. Its base duration grows from 0.68 to 0.84 seconds. The cyan line gets wider near the centre, and the car's recoil, trail, particles, and recorded launch cue respond to the stronger exit. The full safe launch window still counts toward Overdrive and pays its original score.

Across 100 seeded first turns, the first valid release averaged a 16.08% increase and the most centred valid release averaged 20.89%. Both sets earned 500 points and reached the next bend on all 100 roads. The centred inputs used a median additional hold of 183 ms after cyan. In the 390 × 844 browser comparison on road 42, releases 110 ms apart both earned 500 points. At the same point in the run, the speedometer showed 57 km/h after the earlier launch and 67 km/h after the later launch.

## Give Overdrive a fourth decision

Once Overdrive was earned, the meter used to go straight back to zero. On 100 centred runs, bend four earned an ordinary launch even though every attempt lined up within 0.40 m of the following entry. The run had another good release with nothing new at stake.

An Overdrive now offers one extension. On the next bend, a verified launch aimed within half a metre of the entry centre earns a second gold boost. The meter holds the opportunity through the first boost's taper. A wider release can still earn the regular slingshot and begin the next three-launch streak. The extension uses the original turn points and boost profile, and the existing Overdrive record counts activations separately.

With the opening three bends held constant, all 100 centred attempts extended Overdrive on bend four. Releasing as soon as cyan appeared earned 100 ordinary slingshots and zero extensions. A 150 ms hold after cyan earned 59 extensions, and all 100 roads still reached bend six. The same extension also worked at ×8 after the Triple Link on roads 7 and 42 in the simulation.

On road 42 at 390 × 844, I released twice on bend four after matching the first three launches. Both versions paid 1,250 points. The wider release showed 83 km/h and the centred release showed 88 km/h with a gold trail and “Overdrive Extended.” The compact browser view at 320 × 568 showed the extension meter during the next approach and the same gold payoff after release. Run details showed one Overdrive and one extension.

## Let Long Meadow react to a fast pass

Long Meadow reused the farm’s fence and bale rhythm. Its first exit now passes three sheep with separate modelled neck pivots. A boosted pass lifts their heads in sequence before they return to grazing. A steady pass and reduced motion keep them grazing throughout. The group stays in Low detail.

The initial placement appeared on desktop but passed outside the portrait view. Moving the flock toward the middle of the exit straight brought it into view during the head lift for about 0.6 seconds on roads 7 and 42 at 390 × 844. The pasture site was stable across all 100 sampled road layouts. The same road 42 browser replay showed the heads lifting during a 98 km/h Overdrive. With Low detail and reduced motion, the same pass showed the sheep grazing and earned the same 2,000-point Overdrive at the seventh exit.

## Practise the launch handoff

The last lesson previously separated its two swings with 40 m of straight road. The gap between the first exit and the second catch was 2.83 seconds at practice pace. It now uses the short connector from the endless Quick Switch. The same inputs give about 0.88 seconds between catches. The second press can queue before the stripe, and the release instruction follows a cable that is still pulling. One slingshot still completes the lesson. Linking both earns the production Linked Launch payoff and offers a repeat from the results.

I completed all three lessons in the 390 × 844 exported browser build. The final lesson showed “Hold again for the next catch,” then paid 975 points for Linked Launch at the fixed 50 km/h display speed. “Practice again” returned to the third lesson in 193 ms including browser observation time.

## Change the rhythm after the Triple Link

Only 17 of the 100 sampled roads put a sweeper into a sharp counterturn at bends 16 and 17. The third stretch now guarantees that pair and mirrors its direction with the road. It averages 1.85 seconds under load on the sweeper, half a second between cables, and 0.97 seconds under load on the counterturn with centred inputs. The opening and Triple Link geometry stay in their original order.

The first prototype used the full length of the sharp bend. Releasing 150 ms after alignment on both turns linked none of the 100 runs and carried 48 through bend 18. Shortening the counterturn and using a radius at the broad end of the sharp range raised that survival count to 75. With the sweeper still released at 150 ms and the counterturn released at 117 ms, 97 linked and all 100 cleared bend 18. At 133 ms on the counterturn, 30 linked and 90 cleared. The marked Gold Line catch on the following bend moves from three to four metres. The later mark let the Gold Line test inputs earn the bonus on all 100 sampled roads.

In the 390 × 844 web build, I used the development replay through bend 15, then stopped it and drove the pair with two pointer holds. The first exit earned Overdrive. The shorter second hold earned Linked Launch at 111 km/h and awarded 2,600 points at ×8.

## Make fresh roads look distinct

Roads 7 and 42 opened with different geometry in the browser but the same field colours and sun angle. The scene now chooses cool morning, clear daylight, or golden-hour light from the seed. The field, haze and shadow direction change together. The scene updates the existing material and light objects on Retry.

I played the opening lifts on roads 42 and 7 at 390 × 844 in the exported build. The first showed cool green fields and the second showed low sun across the warm pasture. Both displayed the approach stripes, physical winch, and the cyan slingshot. A second road 7 pass at 320 × 568 on Low retained the warm fields and earned the same 500-point launch.

## Let the player hear the launch streak

At the 8× multiplier, the old audio controller sent the same playback rate and gain for the first two launches. Overdrive played the main recording at a lower rate. The intended gain difference between the safe and centred launches was also lost at the volume cap.

The recorded launch now rises by two semitones per streak step, up to four at Overdrive. That sequence starts at its base pitch again after a missed launch, including at 8×. The centred launch uses the gain range between the ordinary launch and Overdrive. The extension keeps the top pitch with a recorded clasp accent. The cue-only mix reached −5.7 dBFS at full effects gain in both the original and revised Overdrive. This measures the layered cue stems.

I played both ordinary launches, Overdrive and its extension on road 42 in the 390 × 844 exported build. The browser reported no errors. The controller and backend checks verified the playback rates, gains and overlays. Phone-speaker and headphone balance still need listening checks.

## Keep the mobile anchor visible before the catch

At 320 × 568 on road 42, the opening winch was clipped by the left edge. During the first handoff, the turn reward could cover the next winch. The portrait camera now starts framed around the car and the first winch, anticipates short handoffs and eases lens changes across releases. A ring marks the winch and becomes a directional marker if the physical station leaves the frame. Endless turn rewards appear above the speedometer.

The first winch stayed inside the usable frame from the opening until the first completed bend on all 100 sampled roads at 320 × 568 and 390 × 844. I drove two slingshots on road 42 in the compact browser view and saw the next winch above both rewards. I also checked the first catch on road 7 in the taller view.

## Give the charged cable a stronger snap

Across 100 seeded courses, centred releases were verified one or two simulation steps after release. Driving by releasing as soon as cyan appeared, 612 of 1,178 verified launches took more than 180 ms to confirm. The previous cable started retracting immediately but its twist quickly lost shape. Linked launches and Overdrive extensions also played the clasp recording at verification and again at the end of retraction.

A charged release now sends a visible snap from the free clasp toward the car. A feathered release makes a smaller flick. If verification arrives while the cable is visible, the returning cable takes on the launch's cyan or Overdrive gold. A late confirmation pays out on the car after the cable is gone. The recording plays once when the charged clasp returns to the car. Reduced motion retains the reward color and leaves out the travelling wave.

On road 42 at 390 × 844 I captured a cyan recoil on a 500-point launch, a gold recoil on a 1,000-point Overdrive at 83 km/h, and an amber recoil from a release that scored a Perfect turn without a launch. The browser reported no errors. The geometry checks cover wave direction, color gating, socket alignment and reduced motion.

## Make a recovered turn feel like a save

In the current 100-road comparison, releasing around 70% through bend four and coasting cleared bend five on 6 roads. Catching the cable again after 240 ms cleared bend five on all 100. A 360 ms gap cleared 72 and a 480 ms gap cleared 19. The earlier regrip often arrived with room to spare, so the previous Close call threshold rarely recognized this kind of recovery.

The game now shows **Turn saved** and the retained multiplier when a regrip corrects a wide release, earns Good or Perfect, and reaches the next bend on a central line with room at all four wheels. The positive moment uses the existing suspension and tire-grip sound. The release and regrip still use the full steering and scoring rules.

At 390 × 844 on road 42, a second pull after an early opening release earned a verified launch and showed “Turn saved · ×2 multiplier kept” as I entered bend two. Repeating the openings without the second pull left the asphalt and reported “Release a little later.” A different regrip that reached bend five next to the outside edge showed the edge warning instead of a save. These checks reproduce the drive and its outcomes. Voluntary retry behaviour still needs player observation.

## Keep short bends chargeable at sustained high speed

I tested coasting through each of the first 18 bends after driving the preceding bends normally across 100 sampled roads. The car left the asphalt every time. A separate attempt to maintain centred releases through 330 seconds exposed the opposite timing problem. With the old fixed charge time, 39 late-run releases reached the turn exit undercharged, and holding longer failed to produce a verified launch in 26 of those cases. Road 10's bend 79 at 151 km/h and road 50's bend 126 at 172 km/h reproduced the missed opportunity.

The late charge meter now credits distance under load at the reference pace. At or below 32 m/s, it still counts real simulation time. The same centred-input probe reported zero undercharged releases across 12,070 late bends after the change. Misses from alignment and driving errors remained. Both old failures now earn Perfect and a verified launch from the same release policy. The change leaves the generated course, pace and steering forces in place.

The road 42 development web replay showed Overdrive at 158 km/h after bend 42 in the 390 × 844 view. Three pointer holds in the production export still earned the opening 1,000-point Overdrive at 83 km/h.

## Change the swing pattern on fresh roads

All 65 early links in the previous 100-road sample reversed direction. The new generator uses a same-side pair when the light bend comes second. That gives 34 roads with the new pair, 31 with an early reversal, and 35 with the later link. The opening bend still uses the original seeded bag.

The same-side pairs averaged a 1.52-second pull, 0.72 seconds between cables, and a 1.71-second pull. The reversal pairs averaged 1.97, 0.62, and 1.86 seconds. All 100 centred-input runs cleared the farmstead and earned a Linked Launch. Releasing 150 ms after cyan on both turns linked 57 of the 65 early pairs, with all 65 clearing the stretch. At 183 ms, 34 linked and 64 cleared. These measure timing tolerance rather than player preference.

I drove the same-side pair on road 3 at 390 × 844. Two separate pulls earned the 1,300-point Linked Launch with Overdrive at 83 km/h. Holding through the gap instead crossed the inside edge after bend two. On road 0 at 320 × 568, I carried a launch through the reversal and cleared bend three with a Perfect turn, while missing the slingshot and breaking the streak.

## Give the Gold Line its own kick

On 100 roads, taking the Gold Line already carried the launch farther down the recovery straight. The gain just after crossing felt smaller than the turn that set it up. In the fixed-step comparison, the average rise from crossing speed to the local peak was 5.0 km/h at bend six and 2.8 km/h at bend 18.

The stripe now gives a second kick of 6% of base pace that tapers over 0.34 seconds. Crossing the lane makes it brighten once and sends out a wider gold wake with a recorded accent. The extra push comes after a verified launch and a wheel-safe crossing. The centre route, score for the line and duration of the extended burst stay as before.

The two 100-road samples now average a 9.4 and 8.2 km/h rise from crossing speed. Cancelling the release or aiming for the centre produced neither a Gold Line award nor a kick in the regression tests.

In a 390 × 844 browser replay on road 42, the qualifying crossing paid 700 points at ×7 and the speedometer rose from 86 to 90 km/h across the captured frames. On road 7, a pointer-driven slingshot that missed the stripe earned its turn reward without the kick.

## Let the launch payoff survive the next catch

Across the first 19 bends of 100 centred-input runs, routine Clean Line notices replaced 400 launch popups after a median 517 ms. That cut into 235 Linked Launch or Overdrive rewards at the busiest point in the run.

On a clean arrival, the entry paint now turns cyan and settles back to amber. The paint responds at the next bend, after the wheel check. Reduced motion keeps the cyan mark steady. The same probe found zero launch popups replaced by routine arrivals. Danger and release instructions can still interrupt a popup. A saved wide release keeps its separate reward.

On road 3 in the 390 × 844 web build, the third cable was already attached and the entry stripes were cyan while the second launch still showed “One more for Overdrive.” The final release paid 1,300 points at 83 km/h. The browser reported no errors.

## Keep the catch tied to the steering contact

The web surface now captures only the contact that owns steering. If the browser cancels it or drops capture, the cable lets go with no launch. A normal lift still qualifies. The primary mouse button can also end a hold while a second button stays down. This follows the browser’s pointer ordering, where capture loss can follow a legitimate lift. [W3C Pointer Events](https://www.w3.org/TR/pointerevents/)

The input regression sent touch lift, cancellation, capture loss, a second finger and a mouse button chord through the production handlers into the game engine. Only deliberate releases earned a launch. On the exported web build, a right click left steering alone, a normal mouse release and a Space release both earned 500-point launches, and pausing mid-hold cleared the old catch on resume. Physical touch remains a separate check.

## Explain a loss caused by the previous release

In 1,200 deliberately mistimed runs, 102 results said to hold before the entry after the next catch was already queued and the wheel had crossed before it could attach. The outgoing release could be lost from the current swing state when the next anchor became active.

The result now retains that release’s direction through its straight. The crossing wheel determines whether the asphalt edge belongs to a straight or to the inside or outside of a bend. The same probe produced no false catch instructions in those pre-entry losses.

On the 390 × 844 browser build, I let go early on road 10 and held for the next catch. The result identified the front right wheel on the asphalt edge and asked for a later release on the previous bend. Holding the first pull about 0.4 seconds longer earned a slingshot and reached the same queued second catch.

## Give later visits to Elm Vale a different rhythm

All 100 sampled courses used a long first pull followed by a short counterturn on the second Elm Vale visit. The second visit now uses that order on 45 roads and reverses the order on 55. The first visit still introduces the long pull and quick counterturn.

The two versions have nearly the same handoff, about half a second. With centred inputs, the new pair averages 0.81 seconds under the first cable and 1.35 under the second. The other order averages 1.41 and 0.73 seconds. All 100 centred runs linked both launches and reached the end of the stretch. An input test that waited 100 ms after cyan on the first turn and 50 ms on the second linked both on all 100 roads. Waiting 100 ms on both linked the 55 sharp-first roads and none of the sweeper-first roads.

The road 42 portrait replay reached the second Elm Vale exit, then showed the short release and longer counterpull again on its third visit. Bend 53 paid 2,600 points at ×8 and extended Overdrive to 170 km/h. The browser reported no errors.

## Give the body weight through release

On roads 7 and 42, the previous visual car roll fell from several degrees to flat in one simulation step when the cable let go. The body now leans in proportion to lateral load and settles on a damped spring. The tyre pivots stay at road contact height while the body carries the latch compression and launch pitch. Combined lean, heading drift and launch pitch were sampled against the shipped body mesh to check bumper clearance.

On the first release on road 42, the body held 3.5° of its 3.7° lean on the next frame and settled around level within 180 ms. The sharp second bend on road 7 reached about 5.5°. The roll curve matched at 30, 60 and 120 render FPS. Reduced motion uses the resting body.

The 390 × 844 browser export showed the marked difference in body attitude between the first and second bends on road 7. I earned two slingshots in both motion settings. The reduced-motion pass kept the body level and still showed “One more for Overdrive.” The browser reported no errors.

## Show what the run earned

On road 42, two launches improved the score best from 1,241 to 1,400. The result led with the missing launch, leaving the new record in the score line as a small numerical change. A finished Overdrive was only counted in Run details.

The results now call out a bend record, a score record, or both on the first crash frame. The third-launch chase stays visible beside the achievement. A completed Overdrive gets its own line when the outgoing streak is no longer one launch away. A tie keeps the existing record and the first run sets a baseline.

On the 390 × 844 browser export, two launches showed “New score record” and “One launch short of Overdrive” together. A third launch on the next road-42 attempt showed both records and “Overdrive earned.” Those messages fit at 320 × 568. A separate Retry press during the crash returned to the driving HUD in 274 ms on this browser test.

## Put the first two launches on the same beat as the kick

In a 100-road input probe, releasing on the first cyan frame earned the first launch and the opening Overdrive on every road. The median release-to-confirmation time was 200 ms across the first four bends. The car needs that time to clear the exit. The previous reward card and Overdrive meter then sampled the already-published turn through a separate 10 Hz HUD timer. The card also started its fade from zero opacity.

The meter and reward now respond to the same confirmed turn as the boost. Each filled pip hits and settles, while reduced motion fills it without the pulse. The reward comes in already visible. A 200 ms release delay after cyan earned the first launch on all 100 roads and the opening Overdrive on 42. The timing and difficulty are unchanged.

On road 42, I banked two launches and cleared the third bend with a Perfect turn that missed the launch. The live streak emptied, and the result overlooked how close that attempt had come. The result now remembers the missed third launch through the following straight and bend, until another turn is scored. I reproduced the finish at 320 × 568 with three Perfect turns, two slingshots, and “One launch short of Overdrive.” Holding a little longer on the third pull earned Overdrive in the same viewport.

The first pip and reward appeared in the same browser sample, 34 ms after the previous unlit sample. The pip hit 9.25 CSS pixels and settled to 5 over the next quarter second. The reduced-motion check showed the same reward and a steady 5-pixel pip.

## Change the second Triple Link

At bends 28–30, the original sequence repeated two direction changes. With earlier bends driven from centred releases, lifting on cyan earned the first slingshot on all 100 sampled roads. Nine of those runs reached the end of bend 31. The early wide launches could leave the car with little room to take the next fast catch.

On the second visit, the first two pulls go to the same side and the third reverses. Later visits alternate that pattern with the original two reversals. The preceding bend sets up enough heading for both pulls. At high pace the same release check reserves more space for a wide exit across the short handoff. The revised bend and connector geometry cleared a 100-road overlap check through segment 195.

In the revised probe, lifting on cyan earned the Triple Link and reached the end of bend 31 on all 100 roads. Waiting six simulation ticks (100 ms) earned the link on 66 and reached the next exit on 98. The gap between the first two cables averaged about 0.57 seconds. These numbers come from scripted input, including centred releases leading into the sequence.

The road 42 development replay at 390 × 844 paid 3,200 points for the Triple Link on both visits. The two-reversal finish at bend 48 reached 160 km/h on the corrected course. At that speed the timing probe had a much narrower window: a three-tick delay after cyan took all 100 roads to bend 49, while a five-tick delay took two. In the production export at 320 × 568, the physical opening anchor and cable stayed visible and three pointer holds earned the opening Overdrive.

## Make the fast Triple Link a timing challenge

On roads 7 and 42 at bend 46, releasing five ticks after cyan still earned a slingshot. The car reached the next bend angled about five to six degrees toward the outside of its turn and crossed the verge during the catch. Across the 100-road probe, 89 earned that first launch at the same delay. Two reached the end of bend 49.

The three linked arcs now open with the forecast pace above 32 m/s. Broader arcs make a few extra frames of pull add less exit angle. The first two bends on road 42 at bend 48 now have radii of about 39 m and 56 m, followed by a 103 m finish. The short gaps still take about half a second each. The two-catch patterns keep their own rhythm.

Five ticks after cyan now earned the full link on 98 of 100 roads, and all 100 reached the end of bend 49. At six ticks, 60 earned it and 98 reached the next exit. A 100-road overlapping-geometry check passed through segment 195. A separate six-road sweep up to a 20-minute distance estimate used at most 534 of the 1,024 road-band sample slots.

In the road 42 browser replay at 390 × 844, the physical winch and cable stayed visible on the broad finale at 130 km/h. The later same-side sequence paid 3,200 points and hit 182 km/h at bend 66. Camera projections also retained the broad winch and a car at least 28 CSS pixels long on roads 7 and 42 at 320 × 568 and 390 × 844.

## Leave a break where the player regripped

On road 42, the released car developed enough lateral slip for the loaded tire marks to resume around 170 ms after letting go. That made the detached coast look like part of the pull. Both marks also shared a heading from the middle of the axle. Each mark now connects its own rear tyre positions, and the loaded outside tyre leaves a wider arc. A lift ends both strokes, including when a regrip falls between two frames. A verified save or Close call adds small cyan flecks at the rear tyres with full motion enabled.

The same test exposed a payout mismatch. The launch popup showed `+500` with one banked pip while the top score still showed 52 points. The count and multiplier now use the same published snapshot as the turn reward. The game store still publishes distance-only score updates on its usual throttle.

On the 390 × 844 web run, the new score already showed 554 and ×2 in the first sampled `+500` launch frame. The second pull earned a save, and the run finished with two slingshots and 1,404 points, matching the old build. Reduced motion at 320 × 568 earned the same result and displayed the save without the new flecks. Repeating the early release without the second pull finished at one bend and 254 points.

## Park at a landmark the player reached

In a 1,000-stop probe, the old record menu picked a future building 568 times. In 16 cases, the selected placement was also absent from the parked scene. The selection used a different road window from the renderer.

On return to the menu after a bend or score record, the car now parks beside a landmark the player passed. The scene draws from the same checked placements as the drive. A single bounded window keeps the last passed regional landmark when the road streams onward. A record reached before any eligible landmark parks the car on the last stretch reached. The camera fits the car and landmark into the space left by the menu. The result still offers immediate Retry.

In the revised 1,300-stop probe, all 1,100 selected landmarks had been passed and appeared in the selected scene. In the browser, two launches on road 42 parked the car by the red Mill Farm gate. A longer seeded replay returned to the windmill, barn, and silo. Both appeared in compact portrait with the Run and Garage controls available.

After bend 17, the road 42 browser replay returned to Elm Vale’s striped shop and clock even after the live road had streamed past the village. The car stayed to the left of the menu at 844 × 390 and above it at 320 × 568. The published build’s first-frame Retry returned to the driving HUD in 270 ms during the browser check.

## Keep the Gold Line alive at higher pace

Following the old catch mark and lifting on the first gold frame paid on 45 of 100 roads at bend 42 and 18 of 100 at bend 60. The prescribed wide entry often used up the room needed to finish the turn at that pace. The later Gold bends now open their radius, keep the length of the pull bounded, and place their catch and scoring marks for that shape.

At bend 42, the same first-frame inputs hit 99 of 100 painted lanes. With a five-tick delay after the cue, 95 hit the lane and 99 carried into and through the next turn. At bend 24, the delayed policy earned the bonus on 55 roads while all 100 reached the next exit. The small carry reserve after a very fast Triple Link also restored the next catch on two roads that the course change had put too close to the outside verge. The overlap probe stayed clear across 100 seeds through segment 195.

I used the seeded development replay through bend 23, stopped it in the pause menu, and steered the final pull with the mouse at 390 × 844. I saw the physical winch and gold alignment before releasing. The lane paid 800 points and the HUD showed 132 km/h on the recovery straight. The production rules still score the actual painted crossing.

## Give the Gold Line and Overdrive one payoff

At bend 42, 94 of the 99 sampled Gold Lines paid during Overdrive. The median crossing came 333 ms after the launch. The old Gold card replaced the Overdrive card, and the brief glow on the paint was easy to miss at that pace.

The Gold Line event now carries its road and turn IDs and whether Overdrive was active when it paid. Full motion shows two bright chevrons travelling forward from the scoring bar. Reduced motion lights the stationary paint. The crossing calls out “Gold Line · Overdrive” when both are active and plays the short recorded accent two semitones higher. The points shown are the Gold Line payout.

The regression tests verify that a crossing during Overdrive produces the combined reward and plays its accent. In the published web build at 320 × 568, the physical winch and attached cable stayed in frame through the opening turn. Three manual pulls activated Overdrive at 83 km/h, and Retry returned to driving in 270 ms. The first two attempts to reproduce the combined reward with the mouse at 390 × 844 missed the Gold Line.

## Make Mill Farm worth going wide

The first Gold Line offered a bonus and a stronger launch, but a slightly late release often crashed the car before the next exit. In the old road's 60-seed probe, releasing five ticks after the gold cue (83 ms) earned no slingshots and nine runs completed the next bend. The opening farmstead now finishes with a broader counterturn and a closer scoring bar. The late catch still puts the car on a wider line. The road paint and HUD now change on the same Gold alignment frame.

With the new shape, a seven-tick delay (117 ms) earned 100 slingshots and 68 Gold Lines across 100 seeds. All 100 carried the next bend. At nine ticks (150 ms), four earned Gold and 99 carried onward. Ordinary centre releases cleared the next bend on all 100 roads and scored zero Gold Lines. The first bend mix and four-wheel contact rules stay the same.

On road 2 at 390 × 844, I linked six manual launches and saw “Gold Line · Overdrive” pay 700 points at 96 km/h with the mill, barn and silo in frame. Another run changed the last hold, paid a smaller Gold reward, and reached bend seven. At 320 × 568 with reduced motion, the physical winch stayed visible through the long pull. That run missed the stripe and still earned six Perfect turns, six slingshots and two Overdrives.

## Make the Mill Farm fence react to the hit

The wider sixth bend removed the old post strike from Mill Farm. I tested several fence angles and found that the wreck used the rail’s contact surface even when the chassis reached a post. Fence posts now take a separate contact and lean away from the hit. A sufficiently fast side hit can tip the chassis. The three straight bays outside bend six follow the edge of the field. All three fit outside the road and cable sweep across 100 seeded layouts.

On roads 7 and 2, the fixed-step probe changed the fifth release and coasted wide onto bend six. Both runs broke the final bay and tipped on its end post. The road 7 regression matches at 30, 60 and 120 FPS. Removing the scenery from the same replay preserved the crossing and score and left the car upright.

On road 2 at 390 × 844, I drove into the last bay and saw the broken timber, neighboring bays, wheel marker and Retry together. The car stayed upright in the manual run. Retry returned to the driving HUD in 283 ms.

## Carry the first Overdrive into bend four

The first Overdrive had faded before the fourth catch on all 100 sampled roads. The next pull began from ordinary pace even after three clean launches. When the player earns Overdrive on bend three, it now carries across the straight and tapers as the fourth cable takes load. The burst still peaks at 26% above pace. Its maximum duration on this straight is 1.52 seconds.

With centered test inputs, the fourth catch averaged 12.5% above ordinary pace. All 100 roads cleared the first six bends and earned the extension. With a 150 ms delay after alignment, 92 runs earned the third-turn Overdrive and 91 still had a speed gain above 3% at the catch. All 100 cleared the first six bends. The later Triple Link and Gold Line regression checks also passed. Road 14 now provides the end-post rollover fixture for the revised opening speed.

On road 42, the previous web build showed 68 km/h with the fourth cable attached. The updated build showed 85 km/h at the start of the boost handoff at 320 × 568 and 70 km/h later in the taper at 390 × 844. The physical winch stayed visible at both sizes. Two releases on bend four paid 1,250 points. The wider line earned a regular slingshot and the centred line extended Overdrive.

## Put a reversal in the first two pulls

The earliest Linked Launch used to arrive after bend three, with many roads waiting until bend five. A separate seed draw now puts a short reversal after the first bend on some roads. I compared the first straight and first arc in 500 layouts. They matched the old geometry exactly, including the sharp openings.

Of those 500 roads, 138 used the new opening. With centered inputs, the next catch came an average of 0.69 seconds after the first exit. The linked payoff arrived at 5.93 seconds on average. With a delay of 200 ms after alignment, 120 of those roads earned the link and all 138 cleared the first six bends. Waiting 217 ms earned 102 links with 136 roads clearing the farmstead. The release and collision rules stayed the same.

The first camera pass leaned too far toward the incoming anchor on short reversals. Reducing that move held both physical stations in view through their respective pulls at 320 × 568 and 390 × 844 in the opening camera regression. On road 1 in the published web build I earned Linked Launch at 74 km/h with the second pull, then Overdrive at 82 km/h with the third. The compact road 11 run also earned the early link after its sharp opener.

## Give Linked Launch its own sound

The road 1 audio trace played the same `burstPerfect` at the normal second-step pitch for an ordinary centered second launch and a Linked Launch. The new Linked Launch cue puts a metal strike and an answering pluck over the recorded engine and wind. It takes one voice and keeps the second-step pitch. The ordinary launch and Overdrive keep their cue identities.

In a rendered mix of the same road and steering inputs, the old cue was 3.4 dB below its backing sounds in the first 50 ms in the 320–3,500 Hz band. The new strike was 2.8 dB above the backing sounds in that interval. The full opening mix peaked at −9.07 dBTP with both volume sliders at maximum. These measurements use the recorded stems and controller gain trace.

The browser decoded all 30 clips with zero failures. I auditioned the new clip and earned the link on road 1. Pause reported zero active effects and loops. With Effects off, the audition added no cue. A phone-speaker listening test still needs hardware.

## Give a missed third launch room to recover

After two centered launches, I delayed the third release 200 ms from the first cyan cue across 100 roads. In the old build, 35 missed Overdrive while earning Perfect, and 27 of those crashed before completing bend four. The old connector gave a marginal exit several extra metres to drift. It now uses the ordinary approach minimum with a small seeded length variation.

At the same delay, 14 missed Overdrive and 13 of those earned another launch by bend five. Across all 100 roads, 99 completed bend four. At a 217 ms delay, 24 missed Overdrive and 16 earned a launch by bend five. The existing contact and scoring rules determine each result. Seed 16 now provides the end-post rollover fixture.

On road 15 at 390 × 844, I saw “Streak reset” and “Perfect turn +800” together while keeping the ×4 multiplier. I cleared the fourth bend and banked another launch at 88 km/h on bend five. At 320 × 568 in reduced motion, the reset showed two stationary outlines and the same turn payout. Perfect turns that miss the last launch play the recorded accent two semitones lower.

## Pay off the edge skim when the car recovers

I drove deliberately wide lines on 100 roads with varying first releases and catch timing. The probe found 101 verified Close calls. Every award arrived while the same turn's card was on screen. The previous feedback waited a median of 367 ms to show the separate +20. The card now adds the Close call line on the award frame in all 101 cases. The original turn points remain visible above it.

The verge grit now follows each wheel within 0.45 m of the road edge using the collision geometry. The earlier effect came from both rear tires regardless of which one approached the verge. During ordinary scrub the particles follow the rear tires. Reduced motion leaves out the moving grit.

At 390 × 844 on road 2, a late first release sent the car along the outside of bend two. I saw grit along the threatened side, the physical anchor during the pull, and “Weak turn +60” with “Close call +20” on one card after the car recovered. The same two payouts appeared at 320 × 568 with reduced motion.

## Hold the winch in frame at high speed

The portrait camera lost the active winch on both sides of late, fast link turns. The new framing sits further across the swing and gives the lens more room to keep the winch away from the edge. The camera limits how fast its aim and lens can move the car across the screen together.

Across 100 roads through bend 49, the longest gap while attached went from 16 to 7 frames at 390 × 844 and from 13 to 4 frames at 320 × 568. At both sizes, the winch centre stayed in the usable frame in every sampled pull from 16% through 90% of the bend. The smallest projected car length at 320 × 568 was 29.9 CSS pixels in full motion and 28.7 with reduced motion. An edge bearing covers the brief gaps around a catch or release. The driving inputs and outcomes matched in both camera runs.

## Repeated runs and touch input on web

Before the final portrait adjustment, the 20-minute Chrome development build test completed 312 bends across 58 starts on roads 1, 7, 11, 15 and 42. Finished runs tallied 49 Linked Launches, 75 Overdrives and 58 contacted roadside objects. It rotated High and Low quality and enabled reduced motion every fourth run. After the first 30-second sample, the renderer stayed at 95 geometries and 8 textures. The largest measured interval in that warm period was 16.8 ms. Startup included one 726 ms frame. A one-minute rerun with the final portrait camera rendered 3,601 frames and completed 15 bends across four starts.

A Chrome touch check used the final production web build at 390 × 844 and 320 × 568. One contact earned a launch. Adding and lifting a second contact during the pull still let the first contact earn exactly one launch on release. Canceling the first contact during the same pull earned zero. Retry brought up the driving HUD within 50 ms of the start of the emulated tap. Reloading the page retained the bend record. These runs used browser touch emulation.

## Carry the Triple Link down the recovery straight

The first Triple Link used the same boost duration as ordinary Overdrive. On 100 roads, the player spent an average of 1.75 seconds at ordinary pace on the recovery straight after earning the three-catch payoff. The boost now uses the available straight, with a cap and a separate approach reserve so the next pull starts at ordinary pace.

Across those roads, time at least 14% above pace rose from 1.00 to 1.67 seconds. The first recovery straight now averages 0.90 seconds at ordinary pace before the next bend. All 100 cleared bend 13. The same comparison at bends 30 and 48 gave 1.61 and 1.57 seconds of sustained boost. The delayed-release probe earned 74 and 60 Triple Links at those bends, and 98 and 99 runs respectively completed the following bend.

In the 390 × 844 production Chrome runs on road 42, emulated touch input earned the same 3,200-point Triple Link in both builds. At 1.3 seconds after the payout the updated speedometer still showed 107 km/h. The previous build showed 85 km/h at that point. The updated run was back to 85 km/h when the extension prompt appeared by the two-second sample.

## Let the Triple Link wake the countryside

The old first Triple Link straight had birds on half the roads. All 50 flocks took flight before the game awarded the launch. The new perch sits down the straight on a fence at Long Meadow or a wall at Elm Vale. The birds wait until the car has earned the linked boost and approaches. They take off one after another, bank along the verge, and leave over the field. The same Blender models render in both quality settings.

In a 100-road projection check, the new takeoff started an average of 0.35 seconds after the award. At least two flying birds stayed in the usable screen area for at least a quarter of a second on every sampled road at both phone sizes. The previous build reached that threshold on 31 roads at 390 × 844 and 32 roads at 320 × 568. The regression runs also checked a broken link, Low quality, and reduced motion. The graphic settings produced identical driving results. Reduced motion kept the birds perched.

In the production browser build, emulated touch input earned Triple Link on road 42 at 390 × 844 and road 7 at 320 × 568 in Low. The captured frames show birds in flight along the timber fence at 106 km/h and the stone wall at 107 km/h. The timber-fence pass was still visible after the score card faded.

## Give Triple Link its own sound

The controller trace on road 42 showed that the third ordinary launch and the full Triple Link used the same two reward voices. The earned link now plays a single recorded cue with two metal strikes and a plucked finish. The timing cue before release and the ordinary Overdrive sound keep their identities.

In the full-volume render of that run, the three new attacks measured 5.2, 13.8 and 18.1 dB above their backing sounds in the 320–3,500 Hz band over 50 ms. The full run peaked at −8.76 dBTP in both renders. The trace shows identical driving and award times. The measurement uses the recorded stems and the live controller's mix targets at a fixed 117 BPM. Phone-speaker recognition still needs a listening test.

In the 390 × 844 production build, an emulated touch run earned the 3,200-point Triple Link. Chrome started the new buffer once. Pressing Pause during the cue stopped that buffer. The device sound and speaker latency were outside this check.

## Let the first slingshot carry into the next attempt

On four fresh roads I used touch emulation to take the first bend, then let the car coast. All four releases earned a slingshot. On the first crash frame the old results showed one bend, points and the wheel that left the road. The slingshot was only visible after opening Run details.

“Slingshot earned · 1 of 3 for Overdrive” now appears beside Retry from the first crash frame. The line also carries the one-launch-short chase, earned Overdrive, Gold Line or Triple Link when appropriate. The rarer awards use counts from the run, so a later plain bend still lets the results credit a Triple Link. Records and the wheel-crossing explanation stay visible.

Chrome touch emulation verified the first-frame line at 320 × 568, 390 × 844 and 844 × 390. The driving HUD returned 78–80 ms after the start of the Retry taps. A subsequent coasting crash showed no award from the previous run. On road 42, the result still showed “Triple Link earned” after a fourteenth-bend crash and Run details counted one Triple Link.

## Make a recovery catch feel like a second pull

On road 42 I let go early, waited about a quarter of a second, then regripped. The earlier browser capture showed the cable still short of the anchor after the second press. Both catches had the same gain in the audio trace. A genuine recovery now renders the cable connected on the first catch frame and plays a stronger, slightly lower-pitched clip from the existing recording bank. The same deliberate-release and coast checks govern the recovery feedback.

Matched touch replays in Chrome showed the cable connect on the second press, followed by “Turn saved · ×2 multiplier kept” at 58 km/h. Both builds reached that point with 575 points. The recorded catch rose from a playback gain of 0.384 to 0.488 with the default effects setting. The updated replay also passed at 320 × 568. The regression covers rapid regrips and interrupted input alongside the successful save.

## Pay the second launch and keep the third at stake

The second launch on road 1 earned 975 points from a Linked Launch. The old payout only said “One more for Overdrive.” The turn card now pays out the 975 points, and the meter reads “One to go” with a gold outline around its empty slot. The target follows the active streak through the next pull.

In the 390 × 844 Chrome touch replay, the 975-point payout and the outlined third slot appeared together. On road 42 at 320 × 568, reduced motion showed the 750-point second launch with the same outline and a stationary fill. Both roads earned Overdrive on the next turn. On road 15, a late third release earned 800 points for a Perfect turn and showed “Streak reset.”

## Bring the wide winch into the catch

The fastest Triple Link handoffs occasionally put the new winch past the edge when the next cable took load. The lens now uses the car’s projected length to limit how far it widens. The camera also starts its existing blend sooner on short links. The station still has an edge bearing for brief gaps.

In the same 100-road probe through bend 49, attached frames outside the usable view went from 71 to 1 at 320 × 568 and from 409 to 11 at 390 × 844. The longest gap fell from six to one frame on the compact screen and from seven to three on the taller screen. Reduced motion had a one-frame longest gap at each size. The smallest car length across both sizes and motion settings was 28.5 CSS pixels.

At 390 × 844, the scripted browser run on road 99 brought the wide winch into view earlier on bend 48. The matched run ended the link at the same 3,200-point payout. A production touch test at 320 × 568 with reduced motion also reached the opening Overdrive.

## Give a late miss on the sharp third bend another chance

I compared 300 roads with the first two releases centred and the third delayed 217 ms after cyan. The third bend drew a sharp profile on 105 roads. On that group, the old opening awarded 32 Overdrives, and 69 runs reached the end of bend five. Increasing the lower radius of the sharp third bend from 20 m to 21.7 m raised those counts to 37 and 92. That leaves a real miss at this timing on most sharp thirds, with more time to start another streak.

In the 390 × 844 production builds, touch runs on road 28 with the same planned delays missed the third launch and paid 800 points for a Perfect turn. The older run left the road before scoring bend four. The updated run cleared it on a wide line and earned another slingshot on bend five. The fixed-step comparison uses exact simulation input times. Browser input timing varies with frame delivery.

## Show the incoming winch before the third catch

At 320 × 568 on road 7, Chrome showed only the edge marker for the wide winch on the short connector into bend 48. The physical winch entered the usable view once the car was already attached. The portrait camera now starts turning toward that winch earlier in the preceding pull. At higher speeds it can pan faster during the short straight. The lens still eases the car’s screen position, and the edge marker covers brief gaps during the transition.

Across 100 roads through bend 70, missed winch frames in the last tenth of a second before entry fell from 295 to 43 at 320 × 568 and from 653 to 152 at 390 × 844. The car stayed at least 29.3 CSS pixels long in that full-motion sample. The Chrome replay showed the winch about 120 ms before the catch at 320 × 568 and about 60 ms ahead at 390 × 844. The winch stayed visible through the pull and both runs earned the same 3,200-point Triple Link award.

## Keep the launch streak in play at high speed

After 100 seconds, a release five ticks after charged alignment earned zero slingshots and reached zero following bends in a 100-road ordinary sharp-bend probe. On the first cyan frame, the same inputs earned the launch and finished the next bend on all 100 roads. The first prototype widened the arc and added too much road, changing the timing of later Triple Links and Gold Lines.

Solo bends now gain radius from the seeded pace forecast and use less sweep to keep the pull brief. The sharp profile retains a minimum sweep of about 33° where the available heading allows it. The opening retains its original bend mix. The quick connectors and Gold Line shapes use their existing generation rules.

Around 127 km/h, a 117 ms release delay launched on 72 of 100 sharp bends and 65 of 100 sweepers. The same inputs finished the following bend on 94 and 87 roads respectively. At 150 ms, none launched and 11 sharp-bend runs and eight sweeper runs carried through. Around 143 km/h, a delay of 83 ms launched and carried on 99 of 100 sharp bends. At 117 ms, 12 launched and 41 carried. The established Triple Link and Gold Line timing regressions still pass. All 100 centred-input runs reached 330 seconds, and the generated sample through segment 325 had no road overlaps.

In matched 390 × 844 Chrome replays on road 42, both releases came five ticks after cyan on bend 45 at about 129 km/h. The older build scored a Perfect turn and crashed before completing bend 46. The revised build earned the slingshot and completed bend 46. A production touch replay at 320 × 568 with reduced motion earned the opening Overdrive on the third bend.

## Turn a rescued second bend into a launch

On 100 roads, the inputs launched out of bend one, released about 70% of the way through bend two, and either coasted or caught the same cable again 250 ms later. Coasting cleared the next bend on four roads. Regripping cleared it on all 100, and 50 earned the slingshot on bend two. With the regrip at 200 ms, 97 earned the slingshot. This gives the player two separate wins to chase after an early lift. They can save the line and try to keep the launch streak.

A verified ordinary launch after a substantial regrip now pays as Recovery Slingshot. It adds 140 ms to the burst and gives the car a stronger recoil as it pulls away. The points and one streak step come from the verified launch. A rescue that misses the release window can still earn the existing Turn saved feedback when the next bend is reached safely.

In Chrome touch emulation on road 42 at 390 × 844, releasing early on the second bend and catching again earned the 750-point Recovery Slingshot and lit the last empty Overdrive slot. The third launch earned Overdrive at about 9.5 seconds. The exact-timing regression compares a recovery with an interrupted one at identical steering inputs. Both earn the same points and exit heading. The uninterrupted one carries 140 ms more burst time. The regression also covers a missed finish and an earned Linked Launch after a regrip.

## Keep the winch in view with a steadier camera

Player feedback flagged the fast portrait pan as disorienting and pointed out that landscape needed the same physical winch visibility. On road 7 in the old 844 × 390 Chrome replay, the wide winch on bend 48 remained offscreen throughout the pull. Using a stronger pan everywhere would have increased the movement the player was reacting to.

The revised view uses a more rearward angle, widens the lens before short handoffs, and caps aim rotation at 2.7 rad/s in portrait and 2.2 rad/s in landscape. The previous portrait peak was 4.6 rad/s. The planned radius is narrower on the widest late Triple Link and Gold Line bends. Trimming optional length after the tighter Triple Links preserves the release timing and keeps the two-second recovery requirement.

Across 100 seeded roads through bend 70, every attached frame kept the winch in the usable landscape view at 844 × 390 and 1200 × 800. Both portrait sizes kept the winch visible from 16% through 90% of every sampled pull, and the car stayed at least 29.5 CSS pixels long. Around the fastest portrait handoffs the winch can still briefly reach the edge, for up to eight frames in the fixed-step sample. The edge marker follows it through those frames. These projections measure framing and rotation. Comfort needs player feedback.

The revised Chrome replay on road 7 showed the physical winch 180 ms ahead of the bend-48 catch at 844 × 390 and kept it visible for all 130 attached frames. At 390 × 844, it entered the frame two rendered frames after attachment. Both replays earned the 3,200-point Triple Link.

## Put the fastest two catches on the same side

From bend 48 onward, the Triple Link reverses first, then places its final two winches on the same side. The player still lets go and catches the second cable separately. Those stations share a view through the handoff, which allows for a broader final pull at the existing camera speed. The first reversal uses a smaller portrait framing shift so its outgoing winch stays visible longer.

In the 100-road test, 59 runs linked bend 48 with a 100 ms release delay and 69 linked bend 66 with an 83 ms delay. All runs cleared the following bend. Across the first 70 bends, the compact portrait view missed 20 attached frames out of 515,235, down from 432 in the previous sample. The 390 × 844 view missed 19, down from 170. The landscape views kept the attached winch visible in the full sample. Some earlier reversals still use the edge marker on approach.

In the road 7 Chrome replay, the physical bend-48 winch was already visible when the approach sample began about 320 ms before attachment. It stayed in frame for all 137 attached frames at 390 × 844 and 844 × 390. Both replays earned the 3,200-point Triple Link. The test covers the last tenth of a second before the catch and the entire final pull in six viewport sizes, with and without reduced motion.

## Let an earned Gold Line carry down the straight

In the 100-road farmstead probe, the Gold Line produced a short kick and then averaged 2.09 seconds below a 3% speed gain before the next catch. The verified crossing now sustains the burst for up to 1.6 seconds, with a distance budget for the next bend. Time at least 14% above pace rose from 0.84 to 1.68 seconds. All 100 runs took the following bend at ordinary pace and cleared its exit.

The later stripes also needed more separation from a centred exit. The old centre inputs earned Gold on 34 roads at bend 42 and 37 roads at bend 54. Catch marks now sit deeper and the stripe sits wider, with a later finish bar on the tighter bends. The same centred inputs earned Gold on one and ten roads respectively. Deliberately following the marks earned 99 and 97. The ordinary line cleared the next bend on all sampled roads at both speeds.

In matching touch replays on road 42 at 390 × 844, the farmstead stripe paid 700 points both times. About 1.13 seconds after the crossing, the old build showed about 76 km/h. The updated build showed about 91 km/h. Both entered bend seven at ordinary pace and completed it.

## Rehearse the Overdrive streak in practice

The old final lesson ended after two launches. The new route gives the player one more catch, enough to learn the rhythm of an earned Overdrive on a 14 m/s road. The third lesson takes about 12 seconds with centred inputs. One earned slingshot is enough to pass after clearing the road. Three linked releases fill the regular meter and trigger the live reward effects.

In the 390 × 844 touch replay, I completed all three lessons, queued each quick catch and saw “One to go” on the second exit. The third paid the 1,600-point Triple Link and triggered Overdrive. The profile recorded the final lesson. The main menu’s Practice Overdrive action reopened the third lesson. The four-viewport projection check kept the physical winch visible through all three practice pulls.

## Set up a stronger second catch on cyan

In the first six bends across 100 roads, releasing on the first cyan frame earned an Overdrive on every run. The second pull of a link still graded Weak on 37 roads because the first release carried the car into a wide entry. Reserving up to another 0.6 m on the outside of early quick exits puts the second catch nearer the middle. The first-cue probe now grades 11 linked turns Weak and 87 Perfect. All 100 runs earned Overdrive and cleared the farmstead. A verified launch from a wide turn now says `WIDE TURN · ×1` on its payoff card when there is no Close call bonus to show.

In the 390 × 844 Chrome touch comparison on road 1, the first release paid 500 points on both drives. The second launch went from 185 points at ×1 to 975 points at ×3. The meter showed “One to go” after both second releases, and both runs earned Overdrive on the third. Fixed-step tests cover the centred handoff and the wide-turn payoff card.

On road 9 at 320 × 568, the scripted release kept a wide linked turn that still verified the launch. Chrome showed “Linked Launch +185,” “Wide turn · ×1,” and “One to go” together.

## Keep the incoming winch in landscape

The earlier landscape check concentrated on attached frames. On road 18, the winch for bend 12 entered the usable frame about 160 ms before attachment at 568 × 320 and about 130 ms before attachment at 1200 × 800. The landscape camera now starts framing wide or quick handoffs during the outgoing pull. It angles slightly further back, opens the lens earlier and uses spare frame space for the approaching winch. The rotation cap remains 2.2 rad/s.

The matching Chrome replays showed the winch about 230 ms before attachment at 568 × 320 and 260 ms at 1200 × 800. It stayed in frame throughout both pulls. The 60 FPS projection sweep kept the full station inside a viewport margin throughout attachment and for the last 200 ms of the approach on the first 70 bends of 100 seeded roads across seven landscape sizes. Compact views can still show an edge marker earlier in the approach, especially at 30 FPS. The projection check measures visibility. Camera comfort on a physical phone still needs a playtest.

## Separate cable charge, alignment and launch

On road 1, a release two simulation ticks after cyan started the recorded throw about 50 ms after the alignment cue. The old alignment recording still played its second tick at 83 ms, over the throw and sometimes the start of Overdrive. The live cue now belongs to the held turn and ends when that cable lets go. In the Chrome touch replay, all three alignment buffers stopped before the throw buffer started. The second pull still earned Linked Launch and the third earned Overdrive.

The charge now has a low metal latch followed by a brief spring resonance, assembled from the credited recording bank. A short dip in the tire layer makes room for it during scrub. The higher alignment ticks also get extra separation as scrub intensity rises. In a twelve-bend replay of road 42 at default volume, the charge attack moved from a median 24 dB below the rest of the mix to 6 dB above it in the 600–3,000 Hz band. The mix still peaked at −11.7 dBTP. That comparison used the recorded stems and gain envelopes. Speaker and headphone perception need a listening playtest.

## Bank the extension toward the next Overdrive

On the first six bends of 100 seeded roads, a centred fourth exit awarded an extension on every run. The extension also emptied the next streak. The wider fourth exit usually reached the second full Overdrive by bend six. The centred path waited until bend seven even with three more verified slingshots.

An extension now supplies the first launch of the next streak. The meter lights that pip while the extended boost is active. Two more verified releases can put the car back into full Overdrive at the farmstead. All 100 centred runs earned it on bend six. All 100 deliberate Gold Line runs also earned the marked crossing, peaked at 32% above pace, and reached bend seven at ordinary pace. The recovery budget reserves the extra distance of the short Gold kick separately from the sustained boost.

In the road 42 Chrome touch replay, bend four showed “1 banked” alongside the extension. Bend five paid Linked Launch and showed “One to go.” A deliberate late catch and release on bend six paid “Gold Line · Overdrive” for 700 points. A quicker replay exposed a delay in the text prompt. The prompt now updates as soon as the same precision window used by the gold road guide opens or closes. Canceling the fourth release still banks zero launches in the fixed-step regression.

## Vary the final pull at Mill Farm

With the first five bends driven normally, a fixed 1.82-second hold on bend six launched on all 160 sampled roads. The barn and mill mark that moment on every road, and the old bend always asked for the same release timing.

The first farmstead finish now draws one of three physical sweeps from the seed. Median centred release times after the catch are 1.60, 1.82, and 2.08 seconds. The old fixed hold now works on 51 of 160 roads. Centred timing earned a launch on all 160. The ordinary release also launched on all 100 roads when it came seven simulation ticks after cyan. All 100 deliberate Gold Line attempts landed the bonus and carried through the next bend.

At 390 × 844 in Chrome touch emulation, the late catch and release for the Gold Line took 1.43 seconds on road 7 and 1.97 seconds on road 64. Both paid 700 points during Overdrive and entered bend seven at ordinary pace. The active winch stayed in frame throughout both pulls.

## Show the speed on the launch beat

The reward card could appear while the gauge still showed ordinary pace. On road 1 at 390 × 844, the numeric readout lagged actual acceleration by 165 ms on the first launch and 149 ms on Linked Launch. The needle then took additional time to move.

The number and needle now respond when the simulation applies the speed gain. In the matched Chrome touch replay they caught up in the first sampled acceleration frame for all three launches. During a boost, a cream pip marks ordinary pace and the needle shows actual speed. The dial also keeps room for higher speeds. In a compact landscape replay with reduced motion it moved about 15 degrees between 128 and 161 km/h.

## Change the first Triple Link on fresh roads

The first Triple Link always asked for two reversals. In the 100-road probe, honoring the first cyan cue on all three pulls earned the link and reached the following exit on 46 roads. The second slingshot often earned its reward and left the car wide enough to lose the third catch.

The seed now gives some first sequences a reversal followed by two same-side pulls. This path has a slightly longer gap before the third catch. The cyan window at the second exit reserves another half metre on the outside, leaving room to catch the last cable. Across 400 roads, 149 used the same-side finish. First-cue releases earned all 400 Triple Links and reached the next exit. With a 150 ms delay on each release, 318 earned the link and all 400 cleared the following bend. At 167 ms, 88 earned it and 397 carried through.

In Chrome, three touch pulls on road 64 earned the same-side finish at 390 × 844. Road 42 kept the two reversals and earned the finish at 568 × 320 with reduced motion. Both paid 3,200 points at ×8, and their active winch stayed in frame throughout the sampled swings. A separate road 64 touch replay in the production export drove all twelve bends from Play and earned the same Triple Link after rebuilding the multiplier from a Weak fourth turn.

## Keep practice playable with one key

After a failed practice attempt, Space used to leave the crash card on screen. On web a fresh press now retries the current lesson, advances a completed lesson, or starts an endless run at the end of the course. The visible button and shortcut use the same results action.

Keyboard-only replays at 390 × 844 and 844 × 390 used Tab to enter practice, held Space through a crash, retried on a fresh press, and finished the three lessons. Both earned Overdrive in the final lesson and entered endless play with Space. Auto-repeat and Ctrl+Space left the practice results in place. Space on the focused Run details button still opened its breakdown. The saved practice checkpoints left the lifetime driving counters at zero until endless play.

## Set up a clean final practice catch

On the final practice lesson, lifting at the first cyan frame on all three pulls earned Overdrive and a Weak final turn. The second release reached the last bend about 1.29 m off centre. The car spent only 23% of that last pull near the centre. The fast keyboard replay showed “Wide turn · ×1” under its Triple Link.

The second exit now uses the same half-metre outside reserve as the first Triple Link on the open road. On the same first-cue inputs, the last pull stayed near the centre and earned Perfect. Across 512 combinations of three separate release delays between 0 and 250 ms, the old lesson produced 60 Weak turns at 60 FPS. The revised lesson earned Overdrive with Good or Perfect grades throughout all 512 combinations at each of 30, 60 and 120 FPS. The 390 × 844 and 844 × 390 Chrome keyboard replays ended with a 1,600-point Triple Link at ×4. Practice uses its fixed 14 m/s pace and can still be passed with one slingshot.

## Open the landscape view before the next catch

On the 568 × 320 view, the broad winch on road 7's bend 12 could still be clipped 150 ms before the catch at 30 FPS. The camera now starts fitting both stations earlier in the outgoing pull. It shares more space with the incoming winch and keeps a longer look down the road through release. The landscape pan limit stays at 2.2 rad/s.

Across 100 seeded roads through bend 70, the 568 × 320 sample had 24 approach frames beyond the station's visibility margin in the last 200 ms at 30 FPS, down from 76 in 43,966 frames. At 844 × 390 it fell from one to zero. Every sampled attached frame fit at both sizes. The 60 FPS sweep fit the full station throughout attachment and the last 200 ms of approach at all seven landscape sizes. The narrowest 30 FPS view can still use the edge marker during a fast approach. These tests measure the projected station. Camera comfort still needs a physical phone playtest.

## Remember how close the run got to Overdrive

The road 7 replay earned two launches, released late on the third bend, earned a separate fourth-bend launch, and crashed on bend five. The old results only showed “3 slingshots earned.” The updated results preserve “One launch short of Overdrive” from the two consecutive launches. The browser replay showed that text during the crash, and Retry cleared it immediately.

## Carry the centred fourth release into the fifth pull

Only 26 of 100 sampled roads carried the first extension into bend five. The other 74 had an ordinary connector, and the speed fell to base pace before the cable caught. The first extension now carries across that connector and tapers after the fifth catch. It keeps the 26% peak, the existing points and the launch pip banked for the next Overdrive.

The fifth catch averaged 19.6% above base pace on the 74 ordinary connectors. All 100 centred runs reached bend seven. On the updated build, all 100 reached bend seven with the fifth release 150 or 200 ms after alignment at each sampled frame rate. With a 267 ms delay at 60 FPS, 52 still launched from the fifth bend and 87 reached bend seven.

In Chrome touch emulation on road 15, the centred fourth release brought the fifth catch to about 84 km/h in portrait and 85 km/h in landscape. Releasing earlier for an ordinary slingshot on the same road reached the fifth catch at 71 km/h. Both fourth releases earned 1,250 points, and both touch runs banked another launch on bend five.

## Give different fifth exits a shot at the Gold Line

Releasing on the first cyan frame of bend five earned a slingshot on 100 of 100 seeded roads. Waiting for the old 3.6 m mark on bend six earned Gold on zero. On most roads that fifth exit puts the car inside the farm bend. It can coast farther while the bend comes around before taking the cable. A wide approach on the outside needs the cable earlier.

Mill Farm now places its catch mark on that projected line. The mark stays fixed while the car coasts. The scoring bar sits nine metres down the straight and extends farther toward the shoulder with the same inside edge. A verified, wheel-checked slingshot pays at the actual crossing. Players can also take the ordinary catch and aim down the centre.

In the revised 100-road replay at each of 30, 60 and 120 FPS, releasing on the first cyan frame of bend five and using the Gold marks earned the bonus on all 100 roads. At a target delay of 100 ms after the Gold release cue, the 30 FPS sample earned 87 Gold Lines and all 100 cleared bend seven. Centred approaches with the normal catch continued to score zero Gold Lines in the regression.

In the road 42 Chrome touch replays, a quick fifth release put the catch about 10 m into the farm bend. Both portrait and reduced-motion landscape showed the mark on the road, paid 700 points with Overdrive active, and reached bend seven. A more centred fifth release set up an earlier catch and paid the same bonus. A progress toast could cover the approach hint at the catch, so “Gold Line · Hold” now takes priority in the brief timing window. Danger guidance takes priority when a wheel approaches the edge.

The 100-road projection check at 30 and 60 FPS kept the centre of the catch mark in view over the last three metres and the centre of the physical winch in view throughout the pull at 320 × 568, 390 × 844, 568 × 320 and 844 × 390.

In the production web export, the timing prompt led to a 700-point crossing at 100 km/h on road 42 in both portrait and reduced-motion landscape.

## Change when the road asks for three catches

Every road used to place its first Triple Link across bends ten to twelve. Thirty of 100 sampled roads now link bends seven to nine, then offer a separate Gold Line at bend twelve. With matching centred inputs on those roads, the time from finishing Mill Farm to earning the Triple Link fell from 17.3 to 9.5 seconds. The early link starts with a reversal and keeps its last two winches on the same side. The sheep on the early Long Meadow route graze after bend ten, where the cable handoffs leave room to see the response.

All 30 early routes paid both bonuses with centred inputs and in the first-cue Triple Link replay followed by a deliberate Gold Line. With all three releases 150 ms after cyan, 25 of those roads paid the linked bonus and all 30 still reached bend thirteen. The first 100 opening stretches matched their previous road geometry through the farmstead recovery.

The early layout exposed a wide arrival after a late second release around bend thirty. A 22 m minimum radius on the pull before that reversal gave the next catch more room. The 100 ms timing probe carried 98 of 100 roads through the following bend and paid the link on 68. The same probe on the first early prototype carried 94.

Chrome touch replays earned 3,200 points on bend nine and 800 more for the Gold Line on bend twelve on roads 2 and 15. The portrait and reduced-motion landscape views kept the sampled winches visible during the three pulls. Road 42 kept its first Triple Link on bend twelve.

Both early roads also paid the 3,200-point Triple Link when driven from Play in the production web export. The revised course exposed a narrow approach margin on road 2 at 1024 × 768. Near-square landscape layouts now reserve more horizontal room for the winch through the existing lens adjustment. The 30 FPS tablet sweep still showed occasional clips on approach and fit every attached station in the sample.

## Pay off a fast regrip

A very early lift can send the car off the outside of a sharp bend before its heading is close enough to project along the exit. Road 7 reproduced that gap on bend two. Regripping saved the line and earned a launch, while the old exit-angle check gave the catch no recovery credit. The release check now looks along the four wheels' coast to recognize that kind of departure.

The 150 ms threshold now counts exactly nine simulation ticks. Across 12 roads and seven release points on bend twelve, all 84 deliberate saves at nine ticks qualified for the stronger catch. The old floating-point comparison qualified none at that bend. A fast coast can also qualify by covering 4.8 m. At bend 80, the eight-tick probe had 63 successful regrips on lines that would otherwise miss the following bend. All 63 received recovery credit, and 51 earned a Recovery Slingshot. A matched road 42 test earned the recovery burst after seven ticks at about 154 km/h. Its six-tick replay earned a standard launch, and interrupting the seven-tick input cleared the recovery credit.

Chrome touch emulation paid 750 points on the steep road 7 save in portrait and left one launch to Overdrive. In reduced-motion landscape, the development replay advanced road 42 to the later stretch. A touch regrip after 133 ms and 5.69 m paid a 2,000-point Recovery Slingshot on bend 80, also one launch from Overdrive.

## Bring back the timing cue on a second pull

The previous hold played only one alignment cue per bend. Across 2,160 scripted regrip inputs on nine bend numbers, 19 attempts regained a charged release window after a coast of at least 150 ms. Each of those second windows was silent. The alignment recording can now play again once on that bend after a deliberate coast and catch. The audio waits for a charged cable on a safe exit heading and stops when the player releases or the line stops being aligned.

The fixed-step regression on road 3 reproduces both alignment windows. The nine-tick coast earns the second cue. An eight-tick coast and a canceled first lift each produce a single cue. Each test run scores the second bend's slingshot once.

The matched simulation replay preserved all 2,160 steering traces and announced exactly the 19 additional windows. In the exported web build on road 3, Chrome played the second alignment cue on bend two in portrait and reduced-motion landscape. The short landscape regrip produced a single cue on that bend. Both regrips scored a 750-point slingshot and left the run one launch from Overdrive.

## Draw the launch along the driven line

The old strip rotated with the car on the next catch and recoloured its full nine metres at a Gold Line crossing. Across 100 seeded roads, the tail missed the earlier driven path by up to 0.74 m. The new wake follows the rear tyres. A Triple Link leaves a wider, warmer stroke, and a Gold Line adds a bright stroke where the kick begins while the earlier amber trail fades.

In the 390 × 844 Chrome touch replay on road 2, bend nine paid 3,200 points for the Triple Link and bend twelve paid 800 for Gold. The rendered wake contained both amber and gold during the crossing. The 844 × 390 reduced-motion replay earned both rewards with the wake hidden. A 90-second browser soak covered five runs and retries with the buffered wake.

## Keep the winch clear of the landscape HUD

On road 18 at 568 × 320, the score sat over the winch during bend twelve in the earlier Chrome replay. The score now takes a shorter row and driving messages sit at the bottom. The camera reserves upper HUD space and starts fitting broad winches earlier, with extra horizontal room near square sizes. The landscape pan cap remains 2.2 rad/s.

The road 18 replay brought the winch inside the view about 350 ms before the catch, up from about 300 ms in the earlier sample. The score text stayed clear throughout the pull. Road 7 also kept it clear at 844 × 390 with reduced motion. In the 30 FPS sweep across 100 seeded roads and five landscape sizes, every attached frame fit the full station. The last 200 ms before the catch included 23 samples past its frame margin, down from 310. The edge marker covers those brief clips on approach. The 60 FPS reduced-motion sweep fit the station on every sampled approach in that interval and throughout attachment.

## Let a precise launch change the next swing

On the 77 sampled roads with an ordinary first connector, both the early safe launch and the centred release used to reach the second bend at base pace. The first slingshot of a streak now carries some of its speed into that catch when it earns Perfect and aims down the centre. The earlier safe release can still earn the same turn points and build the streak. The player can take it or hold a little longer for a faster arrival. The cable still follows the player's hold and the burst fades before the next release window.

In the matched 100-road simulation, all 77 centred first launches carried speed on those connectors, averaging 10.9% above pace at entry. The first-cyan runs arrived at ordinary pace. Every sampled run reached bend twelve with either opening policy. In a separate probe, releases between the first cyan frame and 217 ms after it still earned the opening slingshot and completed the second bend on all 100 roads at each sampled delay.

In the 390 × 844 Chrome touch replay on road 42, releases 100 ms apart both paid 500 points. The early release caught the next cable at 58 km/h. The centred release caught it at 63 km/h, settled back to pace, and earned the second launch. The 844 × 390 reduced-motion replay on road 7 also carried speed into the second catch.

## Start a fresh streak from a wide swing

On 300 roads with the third release delayed 217 ms after cyan, 63 missed Overdrive and 53 of those cleared the next bend. Only three of the 53 launched from bend four using the centred release input. Taking the first cyan cue instead produced 49 launches from the wide swing. Waiting 150 ms after cyan reduced that to two, while all 53 still cleared the bend.

The verified wide release after a miss now earns a Comeback Slingshot. It restarts the meter at one, plays the recorded burst at full gain, and carries its stronger kick down the straight. The Weak grade and its points still apply. On the 100-road subset with the original near-miss regression, the old launch and survival checks still pass. In the 300-road replay, 49 runs used the early comeback and earned Overdrive at bend six after making three new launches.

On the 390 × 844 Chrome replay of road 15, the meter outlined the first pip about 1.4 seconds before cyan. Releasing on the cue paid 110 points at ×1 and reached 84 km/h. Waiting another 150 ms paid 60 points and left two pips at the end of bend six. The early release reached Overdrive there. The 844 × 390 reduced-motion replay on road 28 also earned the comeback and finished the new streak. In a production touch run from Play on road 86, the comeback paid 110 points and the next catch earned a Linked Launch.

## Put a different pair after the twelve-bend recovery

The next Linked Launch always came on bend 17 in the 100-road sample. On 42 of those roads it now comes on bend 15. Bend 14 is a sharp pull averaging 0.82 seconds. Bend 15 is a sweeper on the same side, averaging 1.25 seconds, with about 0.58 seconds to release and catch the second cable. The other 58 roads keep the long pull and short counterturn at bends 16 and 17. A matched geometry comparison preserved the opening through the recovery after bend 12 on all 100 roads.

The average time from the bend-twelve exit to the next linked payoff went from 13.2 to 8.6 seconds on the 42 earlier routes. All 42 linked with first-cue releases. Releasing 83 ms after cyan on the first pull and 150 ms after cyan on the second linked 33, and all 42 reached bend 18. The road 42 fast solo-bend replay still launches and clears its later sharp bend at six ticks after cyan. The seventh tick now misses on that replay.

Chrome touch replays paid 2,600 points for the new pair on roads 15 and 4. The two winches stayed visible during the sampled pulls in 390 × 844 portrait and 844 × 390 reduced-motion landscape. A full production touch run from Play on road 15 earned both the Triple Link at bend nine and the new Linked Launch at bend fifteen.

## Put the next personal best on the road

In 300 returning-player replays with prior bests of two, five or nine bends, all runs beat the previous bend count. The old score toast was visible within the first second of that bend record on 95 runs. Safety and turn rewards took priority on the others. A player could cross a new distance in bends without seeing an immediate record acknowledgement.

The exit of the record bend now has cream checkers along the road edges. They turn cyan on the verified turn and the bend counter changes from `BEST TIED` to `NEW BEST`. The record can land alongside a launch payout. This compares the number of bends across fresh roads and keeps the previous best fixed until the next run. The score record has its own toast.

The 300-road projection check showed the paint before the finish and on the award in every sampled run at 320 × 568, 390 × 844, 568 × 320, and 844 × 390. In Chrome touch replays on roads 42 and 7, the marker changed from cream to cyan on the third exit while the separate Overdrive card paid out. The landscape run used reduced motion. The production build showed the record in results and carried the new best of three into Retry and a full reload.

## Set up the later Gold Line from a different exit

Releasing early on the previous bend and following the fixed Gold catch paid zero of 100 replays at each of bends 18, 24, and 42. Those same roads could still take the ordinary launch. The wider catch is now positioned from the car's coast line, as at Mill Farm. An inside arrival sets up a later catch. An outside arrival brings the mark nearer. The scoring stripe stays fixed during the run and extends half a metre farther toward the verge. The finish paint warms while the charged swing approaches the release angle. Matching ticks beside the car carry the same anticipation when the finish is farther out of frame.

On the same inputs, the first Gold cue paid on 80 roads at bend 18 and all 100 at bends 24 and 42. A 100 ms delay on bend 24 paid nine and carried 98 through the next bend. The same delay on bend 42 paid 78 and carried all 100. The short windows at bends 18 and 54 remain demanding after a wide approach. An ordinary catch and centred release remain available.

Chrome touch replays on roads 42 and 7 moved the bend-24 marks from 4.6 to 12.7 m and from 4.5 to 14.8 m. Both paid 800 points and reached bend 25. The portrait replay showed the ticks near the car about 0.43 seconds before the release. The reduced-motion landscape replay showed the physical winch throughout the pull. A production touch run from Play on road 42 also paid 800 points at 130 km/h and cleared bend 25.

## Keep a missed Gold Line worth playing

On the late village exit, holding for 100 ms after the Gold cue turned the car another 2–3 degrees inward. The long straight turned that small difference into a road departure. The faster village finales now have a broader pull. When the forecast turn rate is high, that pull is followed by the full two-second recovery with the optional straight removed. A wider turn buys release time and the shorter coast makes each degree of heading error carry a little less far. The player still controls the coast and the four wheels still determine both survival and payout.

On the same 100 seeded roads with a wide approach and a 100 ms delay, bend 18 went from 13 to 27 Gold awards and from 67 to 88 runs that cleared the next bend. Bend 54 went from zero to 58 awards and from 31 to 99 runs that cleared the next bend. The first valid release paid on all 100 roads at bend 54. The 100 ms delay can still cost the Gold award, especially farther into the run.

In Chrome, road 15 earned +800 at 118 km/h in portrait and cleared bend 19. Road 42 in 568 × 320 reduced-motion landscape earned +800 at 173 km/h about 83 ms after the Gold cue and cleared bend 55. The winch stayed on screen throughout both pulls. The development replay advanced the opening bends and used emulated touch for the Gold release and the following bend.

A production touch replay from Play on road 42 earned Overdrive on bend three, a Linked Launch on bend five, and a 700-point Gold Line on bend six before clearing bend seven. That replay used the same compact landscape viewport with reduced motion.

The landscape view starts sharing space with the next winch while the lens opens by up to three degrees. The burst push-in eases during that handoff. The pan limit stays at 2.2 radians per second. On 100 seeded roads through bend 75 at five landscape sizes, the station socket stayed on screen throughout every sampled pull and over the last 200 ms before the catch. At 30 FPS, one approach frame at 568 × 320 and three at 820 × 800 clipped part of the footing. The 60 FPS reduced-motion sweep fit the full station in every sampled frame over that interval.

## Let a clean lift feel different as soon as it happens

Across 100 seeded runs, the second launch paid a median 283 ms after a valid release, with a maximum of 467 ms. The cable had already started retracting and the car was still coasting. An aligned lift now holds cyan through the cable recoil, unloads the suspension more sharply, and draws two thin tyre strokes. The longer coloured trail and the speed kick still follow the wheel-checked launch. A regrip stops drawing the first stroke. Reduced motion keeps the cable colour and skips the suspension movement and trail.

In Chrome touch emulation at 390 × 844 on road 42, the short stroke drew within 67 ms of the input at ordinary pace. The second slingshot paid at 250 ms. The third release then earned Overdrive. At 568 × 320 with reduced motion, road 7 still paid all three launches and showed no short stroke. The 300 matched seeded launches produced identical release-to-payout timing before and after, and Retry reused all five mounted models in both browser runs.

The compact landscape production replay on road 42 earned Overdrive on bend three at 82 km/h and cleared bend five. In the earlier portrait run, lifting as soon as cyan appeared on each bend still earned the speed kick, but the third card paid 110 points and showed “Wide turn · ×1”. The later releases in the production run paid 1,000 points for the third bend. Both cards represent the turn grade as well as the streak payoff, so the same Overdrive can feel very different depending on how the player gets there.

## Pay for the streak and the turn

In the 100-road opening probe, releases on the first cyan frame activated Overdrive on all 100 roads. On 15 roads the second launch earned 975 points as a Linked Launch and the third earned 110 points at ×1. Both credited a launch, but the third card made the three-launch payoff look smaller than the preceding turn.

Regular Overdrive now pays 900 flat points, shown above the graded turn payout. A wide finish earns 1,010 points and still resets the multiplier. In all 100 matched opening runs the third payout beat the second. Extensions, Triple Links and practice retain their existing payouts. Across 500 matched runs with five release policies, the car followed the same path, the same turns earned the same grades, and the score advanced by exactly the earned streak bonuses. At bend 12, the first-cyan policy had a median score of 17,368. The centred policy scored 24,291.

On the production web build in portrait, road 29 paid +975 for the second launch and showed `OVERDRIVE +900` with `WIDE TURN +110 · ×1` on the third at 82 km/h. Run details listed the +900 streak bonus, the profile retained the score after reload, and Retry returned to a fresh run in 78 ms in that browser sample.

At 568 × 320, the stacked payout obscured the car during the release. The compact card now places the amount beside the title, with the turn payout below it. The production replay of road 42 showed the car and anchor above the 64-pixel card and paid +900 for the streak and +1,000 for the Perfect turn. The same payouts and profile reload also passed at 320 × 568.

## Spend the first Overdrive on a reversal

Some roads with a light third bend now put their first link immediately after it. In the 180-road sample, 29 took the new route. The third release throws the car into a longer swing in the opposite direction. The next catch came 0.82 seconds after the third exit, down from 1.12 seconds on those same roads, and it arrived about 25% above pace. The fourth turn took 1.78 seconds from catch to scoring, up from 1.38. The first bend still comes from the full seeded mix.

All 29 roads earned the link by releasing on the first cyan frame of the fourth bend. With the third release held fixed and another 100 ms on the fourth cable, 28 also extended Overdrive. With 217 ms of extra hold, all still earned Linked Launch and none extended Overdrive. Both rewards can appear on the same card, and an extension banks one launch toward the next streak.

The shortest prototype could take the incoming winch out of frame in narrow portrait at 30 FPS. Adding 5.5 m to this reversal gave the view time to settle within the existing pan limit. The final projection tests fit the full third and fourth stations in the last 200 ms before the catches and throughout the pulls on the sampled routes at 30, 60 and 120 FPS. In Chrome touch emulation, road 83 at 390 × 844 caught the fourth cable at 83 km/h and paid 1,625 points for the linked extension. Road 2 at 568 × 320 with reduced motion caught the cable at 83 km/h and earned Linked Launch on the earlier release. Both replays reached bend five with the fourth winch in frame throughout the swing.

The production web replay from Play on road 83 also paid 1,625 for the linked extension at 568 × 320, showed the banked launch pip, and cleared bend five.

## Bring a saved run back up to speed

An earned Comeback Slingshot on the way to bend five used to spend its whole boost on the straight. The fifth catch was back at ordinary pace in all 49 qualifying replays from 300 seeded roads. The comeback now carries some of the earned speed into the next cable on ordinary connectors. It tapers during the next pull, with the usual wheel checks and release rules.

The 49 replays now catch the fifth cable at a median 13.4% above pace. All 49 still launched on bend five at each sampled release delay from zero to 150 ms after cyan, reached Overdrive again, and completed bend eight. The experiment also reproduced 14 later comebacks on ordinary connectors between bends 14 and 44. All 14 cleared the subsequent pair in the matched probe.

In Chrome touch emulation, road 15 in portrait caught the next cable at 80 km/h with a base pace of 71 km/h. On road 42 in reduced-motion landscape, a later comeback carried 144 km/h into bend 45 at a base pace of 129 km/h. Both cleared two more bends and earned Overdrive. The winch stayed visible during the tested pulls. These two replays used a simulated lead-in followed by emulated touch for the comeback and the two following launches.

A full touch run from Play in the production web build on road 108 missed the third launch, earned the comeback on bend four, banked another slingshot on bend five, and earned the +900 Overdrive on bend six.

## Let the Gold Line wake Mill Farm

The Mill Farm swallows used to take off about 350 ms before the verified Gold crossing in the matched probe. The same flock flew after every ordinary centred pass. The birds now push off one at a time with the Gold kick. They skim the fence beside the car for about half a second, then fan out past the windmill and into the field.

On 100 seeded roads at five viewport sizes, the seeded perch was available on every road. The flight started with the verified Gold award and stayed in frame for at least 83 sampled frames at 60 FPS. The ordinary runs left the flock perched. Matched Gold runs had identical scores and driving with full motion and reduced motion. The existing Blender mesh pool serves the flight on High and Low detail.

In Chrome emulated touch from Play on road 42, all three birds left the fence after a 700-point Gold Line at 390 × 844. At 568 × 320 on Low detail, all three banked into the field next to the windmill. The ordinary 390 × 844 run cleared the same bend with all three still on the fence.

The production web replays showed the flock on the 700-point crossing at 95 km/h in both orientations and reached bend seven. The 844 × 390 reduced-motion replay on Low detail earned the same 700 points and kept the flock perched. Pausing mid-flight froze all three bird positions and the camera view during the check.

## Show how close the Gold attempt came

Releasing seven ticks after the Gold cue at Mill Farm put 40 of 100 marked attempts within 25 cm of the stripe. All 40 cleared the next bend. Ordinary centred passes could also travel near the inside edge of the lane, so the new reaction requires a catch at the gold mark and a verified slingshot.

A close pass within 30 cm leaves a cream mark where the car crossed, with a short accent from the recorded tyre bank. The ordinary launch carries on. Results keep the shortest gap for a run that missed Gold, even after its presentation event ages out. The score at the crossing, Gold awards, and the next-bend outcomes matched across 4,500 seeded attempts before and after the change. The two ordinary input policies produced no near-miss events.

In Chrome touch replays on road 42, the marked attempts crossed 21 cm from Gold in portrait and 10 cm away in reduced-motion landscape. Both kept the regular launch and showed the distance in results. A compact landscape production replay showed 28 cm and took 80 ms to return to driving after Retry.

The compact landscape reward card now sits at the right on Gold recovery straights, leaving the stripe and crossing mark visible. A reduced-motion replay on road 19 with a simulated lead-in left a visible mark 20 cm from Gold and returned to driving in 88 ms after Retry. A production replay from Play on road 42 also reported 20 cm and returned to driving in 81 ms.

## Follow the landscape handoff through release

In the previous 568 × 320 Chrome replay on road 7, the camera swung back toward the outgoing winch after release while the engine was still resolving the turn. The bend twelve station was offscreen about 386 ms before the catch. The landscape view now prepares for the next winch even during a late hold on the connector. Once released, the view and bearing both follow the incoming station. The camera angles a little farther toward wide reversals and its rotation cap drops from 2.2 to 2.05 rad/s. The road and winch locations use the same seed geometry.

Across 100 roads and five landscape sizes, the full station fit throughout attachment and in the last 200 ms before every sampled catch at 30 and 60 FPS. At 60 FPS it also fit for the last 300 ms. At 30 FPS the number of frames where any part of the station crossed the frame margin between 200 and 300 ms fell from 438 to 26. The remaining clips occurred at 568 × 320 and 820 × 800. Earlier in an approach the bearing can still point toward a winch beyond the screen.

In Chrome touch emulation, after a simulated lead-in to bend ten, the bend twelve winch stayed in view starting about 375 ms before the catch on road 7 at 568 × 320 and 659 ms before the catch on road 42 at 844 × 390 with reduced motion. Both touch sequences earned a Triple Link. The compact landscape production run on road 7 drove from Play and earned its Triple Link on bend twelve.

## Let the player feel the tyres grip again

On roads 2 and 42, the front-left tyre came closest to the verge on the wide second bend. At recovery the old effect scattered flecks at both rear tyres. Close Calls now leave a short cyan stroke along the wheel that skimmed closest. The suspension rebounds once on that side, and the recorded grip sound briefly cuts the tyre scrub by 4 dB. Reduced motion shows the stationary stroke with the same sound and score.

Across 4,800 matched scripted runs, the same 101 Close Calls paid the same 20 points at the same simulation times. One hundred involved a front tyre. Scores, grades, positions and crashes matched the prior build. The cancellation tests cover pausing and interrupting input before the award.

At 390 × 844 on road 2 and at 568 × 320 with reduced motion on road 42, Chrome touch input with fixed-step playback lined up the 1.15–1.16 m stroke with the front-left wheel. It appeared on the same frame as the payout and stayed fixed on the asphalt for about 0.42 seconds. Both runs showed “Weak turn +60” and “Close call +20” together. The compact landscape card now sits to the right so it clears the stroke as the car moves away.

## Change the rhythm on the return to Mill Farm

The old return paid its Linked Launch on bend 23 on all 100 sampled roads. The five pulls leading into its Gold Line had median hold times close to one second. On 28 of those roads, the return now links a short sharp pull with a long opposite sweep at bends 20 and 21. The median holds are 0.86 and 1.57 seconds, with 0.63 seconds between the first payout and the next catch. The linked payoff arrives 7.68 seconds after bend 18, down from 11.88 on the same roads.

All 100 centred runs reached bend 25. The 28 early routes earned the link and the bend 24 Gold Line when the pair used the first alignment cue and the player took the marked Gold catch. On that group, a delay of 133 ms on both link releases paid on 25 roads, with all 28 clearing bend 25. A 150 ms delay paid on 15 and carried 18 through bend 25. All 100 matched courses kept the same geometry through the recovery after bend 18.

Chrome touch replays on roads 15 and 28 used a simulated lead-in to bend 19 and real emulated holds for the pair. Both earned the link together with Overdrive and reached 122 km/h. The 390 × 844 portrait and 568 × 320 reduced-motion landscape captures kept the attached winches visible. Across the 28 early roads, the projection checks fit the full stations through the pulls and for the last 200 ms before the catch at 30 and 60 FPS across five viewport sizes. A separate production replay drove road 15 from Play, earned the new link on bend 21, crossed the Gold Line at 130 km/h for 800 points, and cleared bend 25.

## Give the next run a target

I tied a saved three-bend record and earned Overdrive on road 42. The old results showed both the best and the earned move, but left the one-bend gap unstated. The results now show the exact bend target beside the record, or the score gap when that record is within 250 points. The target uses the final score during the animated count and leaves the earned move on screen. When the run finished one launch short of Overdrive, two filled pips and one outlined pip show how far the streak got.

In production Chrome touch replays, the 568 × 320 reduced-motion result showed “1 more bend for a record” alongside “Overdrive earned.” A separate run in the same viewport showed “156 pts for a score record” with two launches banked. The crash cause and tip fit without scrolling in both. At 320 × 568 in full motion, Retry was pressed about 99 ms after the result appeared and returned to driving in 117 ms while the score was still counting.

## Make an early hold feel registered

On a Chrome touch run on road 42, the game took the first hold about 1.08 seconds before the catch. The previous build kept the entry paint and roof hardware the same and played no cue until attachment. An early hold now brightens and thickens the entry stripes. The existing clasp aims from the roof toward the upcoming winch, with a quiet recorded click to acknowledge the press. On a quick handoff, the paint responds while the previous cable finishes retracting. The clasp primes once that recoil ends.

In an 844 × 390 replay on road 1, the second hold changed the paint and played the queued click within one simulation tick, about 0.65 seconds before the separate latch. On road 7, pressing with about 83 ms left played only the latch. Across 100 matched 90-second runs, 3,492 new queued catches left every recorded trajectory, score and existing event outcome identical.

At 568 × 320 with reduced motion, canceling the touch and pausing both cleared the clasp and restored the entry paint. Requeuing the same winch lit the paint and kept the sound to one click. A production run on road 42 earned its opening Overdrive and returned to driving 83 ms after Retry.

## Carry a clean second release into the Overdrive attempt

On roads 7 and 42, a wide but verified release and a centred release on bend eight both paid 2,000 points. Both reached the next cable at about 80 km/h. Extending the carry to every second launch in a streak changed several late recovery and Gold Line outcomes in the probe. The released version lets a second centred launch carry after the player has earned Overdrive, when the previous launch carried speed or extended Overdrive and the upcoming bend is broad enough to absorb it. Marked Gold approaches use their usual speed.

In 100 seeded replays, 75 centred second launches earned the carry, most often on bend eight. Their paired first-cyan releases scored the same turn points and reached the next cable at base pace. All 75 carried runs earned Overdrive when the following release came on the first cyan frame or 100 ms later. At a 150 ms delay, 74 earned it and all 75 cleared the following bend. The projection check kept the full winch in frame in the final 200 ms before the tested catches and throughout the pulls at five viewport sizes.

In Chrome touch emulation after a simulated seven-bend lead-in, road 7 reached the ninth cable at 86 km/h after the centred release and at 80 km/h after the first-cyan release. Both earned Overdrive on bend nine. Road 42’s tighter ninth bend kept its ordinary arrival speed in the reduced-motion landscape replay.

A production replay drove road 7 from Play at 568 × 320 with reduced motion. Bend seven banked the extension, bend eight paid 2,000 points and showed “Speed into next bend” alongside “One to go,” and bend nine earned Overdrive after the carry tapered.

## Sustain the launch out of Mill Farm

On the first recovery straight, a centred Overdrive and a wider release on the first cyan beat used to reach the same peak speed and taper after 1.15 seconds. A Perfect centre release now spends about a third of a second longer at its existing boost. The extra time grows with how close the projected arrival is to centre. The Gold catch still leads to the wider line, second kick and score bonus.

On 100 roads, the centred sixth release stayed under power for about 22 more simulation ticks at launch speed and earned the same turn points. Every run reached the next cable at base pace and cleared the next bend. The first-cyan and marked Gold runs at Mill Farm kept their previous launch and scoring outcomes. At later recovery straights, the earlier arrival can change the exact release tick on subsequent bends. The 100-road camera sweep kept the full winch in frame for the final 300 ms before the sampled catches and throughout attachment at five viewport sizes and at 30 and 60 FPS.

The road 7 production touch replay at 390 × 844 stayed at or above 90 km/h for about 1.42 seconds, up from 1.05 seconds in the earlier build. Both replays peaked at 96 km/h and completed bend seven. On road 42, the 568 × 320 replay with reduced motion took the wider catch, earned the 700-point Gold Line at 95 km/h, and completed bend seven.

## Let the second launch build toward Overdrive

In 77 of 100 seeded openings, the first two launches left the same 36 cm cyan tyre stroke even though the second played a higher launch accent. The other 23 opening pairs had a Linked Launch and a 48 cm mint stroke. The second banked launch now leaves a 48 cm cyan stroke or a 54 cm mint stroke on a link. Both trails linger a little longer. Overdrive turns the wake gold and holds it for longer again. The stronger wake begins at the verified boost and follows the rear tyres.

Across the 100 matched roads, the same inputs produced identical bend counts, distances and scores. The existing 32-sample buffer carries every stroke, and reduced motion suppresses the wake.

In the 568 × 320 Chrome run on road 1, the reward card covered the rear tyres during the Linked Launch. Paid rewards now sit at the lower right in compact landscape. An approximate projection check of the first three boosts across 100 roads put some visible wake under the card in 29% of sampled frames at that size, down from 69%. The card missed the actionable winch in those samples. The final web replays showed the ordinary second wake in 390 × 844 and the linked second wake in 568 × 320. Both earned Overdrive. The reduced-motion landscape replay earned the same opening Overdrive with the wake hidden.

## Give the player an earlier catch after a narrow loss

I delayed the third release by 217 ms after cyan on 300 seeded roads. Sixty-three runs missed their first Overdrive and reached the next approach. Ten of them still crashed after taking the fourth cable at the usual entry. Their trajectory was moving farther toward the outside of the next bend. Waiting until after the entry reduced the number of saves further.

The next anchor can now catch a queued hold up to 0.15 seconds before the normal entry on that outward line. The chevrons move to the catch point. The same cable force and all four wheel checks apply. The missed turn still empties the meter, and the fourth turn earns a Comeback Slingshot only after a verified release.

With the same 217 ms delay, the new catch raised the number of runs clearing bends four and five from 53 to 63. The number that earned a comeback on bend four rose from 49 to 60. At a 233 ms delay, 97 of 102 cleared both bends, up from 47, and 92 earned the comeback. At 250 ms, 79 of 105 cleared both bends. All 126 matched runs where the input waited for the usual entry kept the same outcomes in the 217 ms comparison.

With an automated lead-in and emulated touch for the save, Chrome showed the cable attach about 2.0 m before the bend on road 30 in portrait, and 2.46 m before the bend on road 94 in reduced-motion landscape. Both earned the comeback and rebuilt Overdrive by bend six. The projection sweep kept the full winch in view for the final 200 ms before the early catches and throughout the sampled pulls at five viewport sizes, at 30, 60 and 120 FPS. On a separate production run from Play at 568 × 320, road 94 went from “Streak reset” to the 110-point comeback and earned Overdrive at 96 km/h on bend six.

## Give a rebuilt Overdrive its own payoff

In the opening recovery probe, 223 runs earned a Comeback Slingshot and rebuilt Overdrive on bend six. Previously the payout looked and sounded like any other Overdrive. The rebuilt streak now has its own gold card and replaces the usual second accent with the pitched recorded Perfect sound. Results keep the rebuilt streak as the run highlight. The two-cue stems peaked at about −5.7 dBFS in both versions at full effects gain.

The Mill Farm swallows climb and fan out over the field when the rebuilt streak launches down the centre. All 210 centre replays triggered the climb. The other 13 cleared the Gold stripe and kept its low flight and separate points. The 300 ordinary centre replays left the birds perched. Turn grades, speeds, scores and distances matched across all 1,200 before-and-after replays.

In a production touch run from Play at 568 × 320, road 94 earned the 110-point comeback, rebuilt Overdrive for its 900-point streak bonus, and showed “Overdrive rebuilt” in results. Chrome touch replays after an automated lead-in showed all three birds airborne at 390 × 844 and at 568 × 320 on Low detail. In the reduced-motion replay they stayed perched through the same reward.

## Change the timing of the first same-side Triple Link

On some roads the late Triple Link's middle pull was under a second, followed by a finish that held the cable for about two and a half seconds. When the late sequence has a sharp middle and two same-side winches, the middle now uses a wider radius and takes a little sweep from the final bend. The first reversal has six extra metres for the wider winch to come into view. The other same-side roads keep their quick middle and long finish.

The new pattern applied to 27 of 300 roads. With matched centred inputs, the median middle hold went from 0.98 to 1.90 seconds and the final hold went from 2.57 to 2.23 seconds. All 27 earned the link on the first cyan cue. At 150 ms after cyan, 26 earned it and all 27 cleared the next bend. At 167 ms, eight earned it and all 27 cleared. The first ten bends and the heading out of bend twelve matched the earlier geometry across the 300 roads.

The full winch stayed within the viewport during the pulls and for the last 200 ms before the sampled catches across five sizes. One 120 FPS portrait frame came within about two pixels of the edge on road 110. The camera retains its existing motion limits.

In Chrome touch replays on road 64, the middle hold lasted 1.92 seconds at both 390 × 844 and 568 × 320 with reduced motion. Both earned 3,200 points for the Triple Link. A separate production run at 568 × 320 played all twelve bends from Play and reached 107 km/h after the 3,200-point award.

## Make the last two pulls worth linking

Lifting one simulation tick before cyan on the first Triple Link turn let 149 of 150 opening replays link the final two turns. A centred finish and a wide verified finish both paid the ordinary Linked Launch and held the same 22% peak for the same time. The early miss left a chance to rebuild, but the final release offered little reason to go for the centre.

On the last pair, a verified release now holds that peak longer when its projected arrival is within half a metre of the next entry centre. It uses the Linked Launch points and pays with a longer burst. The two launches still fill two Overdrive pips. The full three-launch link keeps its stronger kick and longer rush.

Across 4,800 matched replays, 682 earned the longer boost. All 682 kept their turn points and reached the next catch at base pace. The other 4,118 runs had identical outcomes. Time at least 14% above pace grew from 0.68 to 0.90 seconds on the early finish at bend nine and to 1.13 seconds on the finishes at bends twelve and thirty. The camera projection held the full winch in frame through the following pulls and during the final 200 ms before the sampled catches at five viewport sizes.

After an automated lead-in on road 42 in Chrome, two touch replays missed the first launch and earned 650 points on the last pair. The centred release stayed at least 14% above pace for 1.08 seconds, compared with 0.67 on the wider release. Both earned Overdrive on the following bend. Road 2 showed the longer boost and the same follow-on payoff at 568 × 320 with reduced motion. In a production touch run from Play, canceling the first release on road 42 still left two verified launches to earn a 2,600-point Linked Launch at 103 km/h, then Overdrive on bend thirteen.

## Make the next cable take the load

On road 42, Overdrive took bend four's cable at 77 km/h. Breaking the streak brought the car to the same catch at 67 km/h. Both used the same recorded latch and attachment compression, despite the difference in speed. Road 7 also carried 86 km/h into bend nine after a centred release, about 6 km/h above base pace.

When the first catch on a bend retains at least 5% extra speed, the car leans into the load, the winch dips farther, and one recorded latch from the existing audio bank plays more firmly. The response scales with the boost that reaches the cable. A regrip does not repeat the effect. Reduced motion suppresses its body and winch motion and keeps the audio cue.

Across two input patterns on each of 100 roads, all 6,000 catches agreed with the measured speed threshold. All 200 matched replays kept identical driving, scores, and gameplay event timing. Chrome touch replays after a simulated lead-in kept the full winch on screen over the last 200 ms of approach and throughout the tested pull in 390 × 844, 568 × 320, and 844 × 390. At 568 × 320, the measured winch dip was about 14 cm for the boosted catch and 8 cm at base pace. Reduced motion suppressed the winch dip and roll. Chrome confirmed playback dispatch of one loaded latch. Perceived weight and acoustic onset still need player listening.

A separate compact landscape replay on the production build drove from Play, earned the 1,250-point Overdrive extension on bend four, and cleared bend five.

## Give the return to Elm Vale a different beat

All 100 tested roads used to put the link at bends 34–35 on the return to Elm Vale. Some roads now put it at bends 32–33, just inside the village. A short sharp pull leads into a longer sweep in the other direction. The median time from the previous recovery to the linked payout went from 11.25 to 7.08 seconds on the 44 roads that drew the earlier pair. The opening visit keeps its existing rhythm.

At higher pace, some later visits use the early pair with two winches on the same side. The first swing stays short, then the player releases and catches another cable for the longer swing. The shared side keeps the physical winches in view. The staged layout draws from the road seed. Both patterns share the existing launch rules and every sixth bend retains its recovery. The Gold Line at the fast village finish keeps the same stripe and has a catch mark one metre farther along the bend.

Across 171 sampled early pairs through bend 87, centred lead-ins and releases 83 ms after cyan on both pulls earned every link and cleared the bend after the village recovery. The full station fit during the last 200 ms before the catches and throughout the tested pulls at six viewport sizes, at 30, 60, and 120 FPS. The Gold probe on bend 54 paid on all 100 first-cue releases. At 100 ms after the cue, 52 paid and 96 cleared the following bend.

With a simulated lead-in and touch controls in Chrome at 390 × 844, road 1 paid 2,600 points on bend 33 and carried the second cable at about 140 km/h. Road 2 used same-side pulls on bends 50–51 at 568 × 320 with reduced motion. It paid 2,600 points and reached the second cable at 163 km/h. Both winches stayed in frame. A separate compact landscape production replay drove from Play, linked bend 33 with Overdrive, and cleared bend 34.

On road 48, the 568 × 320 reduced-motion touch replay earned 800 points on the updated Gold finish at 173 km/h and cleared bend 55. An earlier run with a delayed release missed the stripe and crashed. Both used a simulated lead-in.

## Carry the sharp second pull into the first Overdrive attempt

On the ordinary opening links, the second boost used to taper before the third catch even on a precise release. When the first launch already carried and the sharp second bend earns a centred Perfect launch in one pull, its boost now reaches the next cable. The broad third bend takes the speed as the existing taper plays out. A wider verified release keeps the same turn payout and still banks the second pip.

The first probe extended this to all eligible second pulls. That shifted several later recovery and Gold Line test cases. The final version uses the sharp second bend and the existing broad-entry check. Across 3,000 paired replays on 300 roads, 48 roads earned the opening carry with 240 input sequences. The median time at least 14% above pace grew from 0.66 to 1.18 seconds, and median speed at the third cable rose from 63.4 to 68.9 km/h. They kept the same second-turn points and all earned Overdrive and cleared bend eight. The other 2,760 replays kept identical outcomes.

On road 7, the wider touch release in Chrome paid 750 points and reached the third cable at 64 km/h. The centred release in reduced-motion landscape earned 750 points and reached it at 69 km/h. Both earned Overdrive. In the projection sweep of all 48 qualifying roads, the physical winch fit during the final 200 ms of approach and throughout attachment at six portrait and landscape viewport sizes and at 30, 60, and 120 FPS. A production run from Play at 568 × 320 showed “Speed into next bend” and “One to go” together, then earned the 900-point Overdrive bonus on bend three.

A portrait touch run from Play on road 195 paid the same 750 points, took the full third winch at 68 km/h and earned Overdrive.

## Rebuild a later Overdrive after saving the next bend

The early queued catch previously applied before the first Overdrive. Later, a missed third launch could leave the car on asphalt but approaching the next winch too far outside to get back with the usual catch. The next cable can now catch a queued hold up to 0.13 seconds earlier on that line. The road paint marks the same attach point, the missed launch still clears the meter, and the saved turn pays its usual grade.

Across 3,362 later misses on 75 roads through bend 75, 638 met the new early-catch conditions. With normal-entry timing those lines lost the next bend. With the early input, 491 cleared it and 268 also cleared the following bend. A safe entry after the save triggered the existing recovery event on 360 attempts. A Good or Perfect launch after a saved turn can start the existing Comeback Overdrive presentation. A total of 194 scripted runs completed three fresh launches for that payoff. A cancellation check passed the same bends and scored the same points with the recovery celebration cleared.

The 390 × 844 Chrome touch replay caught bend ten about 2.5 m early at 81 km/h, earned a 60-point Weak turn, then rebuilt Overdrive on bend thirteen. The 568 × 320 reduced-motion replay caught bend forty 3.76 m early at 125 km/h and rebuilt Overdrive on bend forty-three. Both used a simulated lead-in followed by emulated touch for the catch and all three new launches.

A separate 568 × 320 production replay drove all thirteen bends from Play with emulated touch. The ninth bend reset the streak, the tenth paid 60 points, and the next three releases earned the 900-point Comeback Overdrive bonus.

The projection sweep fit the full recovery winch in 99 sampled situations at six sizes and 30, 60, and 120 FPS. Compact portrait views hold the outgoing winch longer on broad saves and ease into the following catch. Both winches fit at all sampled landscape sizes through the recovery and following catches. At the narrowest portrait sizes, the following winch can still briefly leave the frame on fast exits held through the full release tail.

## Let a later comeback wake the countryside

The Mill Farm comeback already had a flock. The 194 later saves that rebuilt Overdrive in the previous probe all finished on ordinary exits, where there was no takeoff connected to the reward. Those exits now have swallows on an existing fence or village wall. The birds lift in sequence when the verified comeback actually accelerates the car, skim the verge, and bank away from the road. Normal passes leave this flock perched.

All 194 matched comeback replays placed the flock and started the takeoff one simulation step after the award. Putting the perch in the first part of the fence and flying alongside the verge brought more of the flock into portrait. At 60 FPS, all three bodies fit for at least 0.22 seconds in 186 of the 194 projected 390 × 844 replays and every projected 568 × 320 and 844 × 390 replay. At least one bird stayed in frame for over half a second in all three views.

After a simulated lead-in and emulated touch on road 7, Chrome showed the swallows on the verge beside the Comeback Overdrive card in portrait. The outer bird was partly cropped on that release. Road 0 showed all three birds on bend forty-three in 568 × 320 on Low detail. Pause froze their poses. At 844 × 390 with reduced motion, all three stayed perched through the same reward. The regression fixtures also checked stable perch placement across scenery updates and the same driving outcome when the recovery credit was canceled.

A 568 × 320 production replay drove from Play through bend thirteen and showed all three swallows beside the car at 110 km/h. Across 16,200 sampled scenery windows on 100 roads, at most nine birds shared the existing pool of 48 body instances.

## Give an aligned lift its own sound

On the first cyan cue across 300 opening bends, the median time from lift to a verified launch was 183 ms. On 200 of those roads it exceeded 150 ms. Starting farther down the same straight brought the first catch forward, but changed subsequent release and recovery cases in the regression sweep. A lift on a charged, aligned line now plays the existing short mechanical snap immediately. The snap reduces tire level for its attack. The separate launch accent, speed and points still follow the verified exit. Canceled input and disabled effects stay silent.

In a 568 × 320 production Chrome replay from Play, the snap started about 14 ms after the touch lift and the recorded Perfect launch followed about 84 ms later. These measurements track Web Audio dispatch. The existing max-volume reference mix peaked below −7 dBTP at both tested tempos.

## Keep the next station in landscape through a fast reversal

On the late Triple Link reversal, the outgoing and incoming winches sit on opposite sides. At 30 FPS the camera could still be settling as the car approached the next catch. These connectors gain up to four metres above a forecast pace of 38 m/s. Other reversals retain their spacing. The landscape lens leaves a little extra horizontal room for the station footing during approach. The pan cap stays at 2.05 rad/s.

In a 100-road replay through bend 74, the full station fit throughout every sampled landscape pull and throughout the final 200 ms before each catch at 568 × 320, 844 × 390 and 820 × 800. At 30 FPS the number of samples where the station crossed the frame margin between 200 and 350 ms fell from 152 to 50 across the three sizes. At 60 FPS it fit throughout that interval. Earlier stations can still be beyond the edge on long approaches. Chrome replays with a scripted lead-in at 568 × 320 and at 844 × 390 with reduced motion verified that the physical winch was rendered throughout the tested approach and pull.

## Keep a later Overdrive moving into the next catch

On 100 roads through bend 76, the 1,170 sampled later Overdrives on ordinary straights all returned to base pace before the next winch. Automatically extending the centred boost made a high-speed miss harder to recover from on road 42. The carry now takes two actions. Aim the Perfect release down the centre, then queue the next cable while the boost is still strong. A broad next bend can take the carry. The white queued stripes turn cyan, and the existing winch, suspension and latch respond to the higher speed.

Using that early hold, 188 verified Overdrives reached the next catch at a median 9.8% above base pace. All 100 scripted runs reached bend 76. Taking the first cyan cue on bend 21 still earned Overdrive on every sampled road but left the next catch at base pace. The two timing choices paid the same grade and streak points on the matched first-cyan and centred drives at that bend. The projection sweep kept the full station in frame for all sampled carried approaches in the last 200 ms and throughout the sampled pulls at the four tested sizes at 30 FPS.

In Chrome, emulated touch lifts and early holds after a scripted lead-in reached the next winch at about 107 km/h on road 2 in portrait and 106 km/h on road 42 in reduced-motion landscape. Both played one loaded latch and settled at base pace by the following release. The earlier lift on road 2 paid the same turn and streak rewards and reached the winch at about 98 km/h. A repeat on the exported build at 568 × 320 with reduced motion also showed “Speed carried,” kept the physical winch in frame, and cleared bend 22.

## Connect the first launch to the second pull

At 100 ms after cyan, the first release earned a slingshot on all 300 roads in the opening probe. On 143 roads it reached the second bend at least 5% above base pace. A slightly early Perfect launch can now keep speed if the line passes within one metre of the next entry centre, the second bend is broad enough, and the player holds again before the boost tapers. The first bend and its payout stay the same.

At that timing, 205 roads now carried speed into the second pull. Across 1,800 matched replays, 146 additional launches carried speed. They reached the second winch a median 117 ms sooner and 8.5% above base pace. The first-turn results, Overdrive outcomes, and whether the runs reached four completed bends matched the baseline across the full replay set. The full winch fit for the last 200 ms before each new carried catch and throughout the sampled pulls at six viewport sizes and at 30, 60 and 120 FPS.

In Chrome emulated touch replays from Play on the exported build, the same 500-point release on road 15 reached the second winch at 63.5 km/h with the early hold and 58.7 km/h when the hold started at the bend. Both used reduced-motion landscape. A 390 × 844 replay on road 71 reached the second winch at 63.2 km/h on a base pace of 58.0. A separate real-time replay on that road followed the displayed release cue, queued the next winch, and caught it at 63.1 km/h. The winch stayed in frame, and each carried catch played one loaded latch.

## Let Overdrive read beside the car with sound off

In the compact landscape replay, the score reward could cover most of the gold tyre wake immediately after the third launch. The verified boost now adds two tapered gold streaks alongside the car. Their length and brightness follow the acceleration. Reduced motion keeps the shorter streaks steady while the boost is active, alongside the existing static meter.

Muted Chrome touch replays from Play showed the streaks on the third launch in compact landscape and portrait, as well as in landscape with reduced motion. They stayed clear of the points card in those replays and cleared immediately on Retry. In the projected openings of 100 roads, the bright centres of both streaks stayed in the viewport on every sampled Overdrive frame with at least 400 ms of boost remaining. At least one side was clear of the reward card in about 97% of the compact landscape samples and all samples at the other two tested sizes.

The silent 90-second Chrome soak started five runs and observed six Overdrives in 5,398 frames. Both reported 30-second windows had a 16.8 ms p99. Scene geometries rose from 89 to 99 between those samples, with eight textures at both points. The flare regression verifies one geometry across retry.

## Give a missed second launch a route back into the run

On a late lift after one launch was banked, a Good or Perfect turn could leave the car aimed wide of the following catch. The recovery entry now moves up by at most 120 ms of base pace when the projected line needs it. An early hold takes that cable. The turn grade and normal wheel contacts apply, and the lost launch clears the streak.

Of 434 opening misses on 300 roads, 75 more completed the next bend with the early hold. All 75 also completed the bend after that. A total of 86 early catches reached the next entry cleanly and earned Comeback Overdrive with three fresh launches in the scripted replay. Across 1,300 matched later misses, 147 more reached the end of the following bend. The full winch fit during each of the sampled 131 opening pulls and throughout the final 200 ms before their recovery catches at five viewport sizes and 30, 60, and 120 FPS.

On the exported web build with emulated touch and sound muted, road 14 at 568 × 320 with reduced motion caught the third winch 1.66 m before the ordinary mark. The save paid 60 points, and the next three launches earned Comeback Overdrive on bend six. Portrait replays on roads 7 and 14 also earned the comeback and kept the full winch in frame. Waiting for the ordinary mark on the road 7 control run ended the drive after bend two.

## Share the handoff between road spacing, lens and camera angle

The camera now begins following the next winch in portrait as soon as the old cable is released on a short connector. The lens opens a little more as the handoff starts, the camera swings a shorter distance sideways, and the rotation cap drops from 2.7 to 2.4 rad/s in portrait and from 2.05 to 1.85 in landscape. The fastest late reversals into the same-side finish can place the receiving bend up to 1.25 m farther along the connector.

In the 100-road landscape replay at 30 FPS, the full winch fit throughout the sampled pulls and the last 200 ms before each catch at three sizes. One scripted drive ended four bends earlier on the revised late route. In the smaller portrait sweep, a few fast handoffs still cropped the winch footing. Muted touch replays from Play at 390 × 844 and 568 × 320 with reduced motion kept the full recovery winch visible and earned Comeback Overdrive on bend six.

## Widen the lens before turning the camera

Wide hooks and short connectors now open the lens earlier in portrait and landscape. The camera retains some angle toward the winch, with a lower rotation cap, less banking, and a smaller launch push-in. The horizontal on-screen sweep of the car is capped about 21% lower. Steering, roads, and scoring are unaffected.

In the 15-road projection sweep through bend 50, the car stayed above 29 CSS pixels at 390 × 844 and the attached winch socket stayed in frame. The compact 320 × 568 view can still briefly crop a wide winch. The bearing covers that case. The landscape suite checks the full winch at five widths and 30, 60, and 120 FPS. Muted Chrome touch replays on road 14 kept the full recovery winch visible at 390 × 844 and at 568 × 320 with reduced motion, then earned Comeback Overdrive on bend six.

## Inset wide winches for a steadier view

Broad bends place the winch closer to the asphalt and slightly toward the exit. This keeps it beside the car later in the pull. The portrait camera follows less of the car’s turn, and both layouts use smaller framing offsets. The horizontal screen sweep is capped about 30% lower than the previous pass.

In a reduced-motion projection sweep on 100 seeded roads through bend 66 at 30 FPS, the full station fit in all sampled attached frames at 320 × 568, 390 × 844, and 568 × 320. The car stayed above 29 CSS pixels at both portrait sizes. A few incoming winches still briefly reached the frame edge just before short portrait catches. The compact portrait regression tests the full station and car on broad catches and pulls at 30, 60, and 120 FPS.

## Show the next winch before a tight reversal

The receiving winch sits closer to the road and farther toward the approach on tight reversals. The portrait lens starts making room while the car is still on the outgoing cable. Pan and screen-movement limits remain the same. The simulation uses the same road and catch timing.

The full winch stayed within the frame for the final 300 ms before every sampled reversal entry across 100 roads through bend 66 at 320 × 568, 320 × 640, 360 × 800, 390 × 844, and 568 × 320. The projection sweep covered 30 FPS with reduced motion and 60 FPS. The regression test also covers 120 FPS and checks camera motion throughout the drive.

In muted Chrome replays, the mounted winch stayed visible from about 470 ms before the catch on road 25 in compact portrait, about 510 ms in compact landscape, and about 630 ms on road 92 in portrait. Each replay cleared the tested bend.

## Hold one wider view through a reversal

The wider lens carries across release and holds for 120 ms after the next attachment, then eases back in over 650 ms. If another reversal is already approaching, it inherits the wide view. The projected car length can still call for a small correction in compact portrait.

In the seed 25 projection replay at 390 × 844, the effective zoom previously varied by about 42% from 300 ms before the catch to 120 ms after it. The new lens held it steady over that window, and it varied by about 2% at 320 × 568. The camera regressions cover the receiving winch, the return after a single reversal, consecutive reversals, and retry at 30, 60, and 120 FPS.

## Make a clean lift feel like a launch

In the reference browser game, a long first hold ended with a tight tyre trace and an inside-edge crash. Shortening the hold produced a straightening car, a visible `perfect x1` reward, and another anchor already ahead. A follow-up hold reached the second bend. The contrast came from how abruptly the cable gave way to the next input and how plainly the tyre trace showed the result. The site describes Fever after three perfect turns. The short replay here covered ordinary catches and releases. [Sling Drift](https://slingdrift.com/)

Sling Skid already has distinct bend shapes, an immediate recorded snap, an unloading tyre trace, and a three-launch target. On the first cyan release in 100 seeded runs, the tether and car pose could react while the speed still took a median 200 ms to rise by 6%. That gap was long enough for an aligned lift to feel like another ordinary coast. An early prototype added speed on every aligned release. It disturbed several narrow recovery, Gold Line and release fixtures, so the tuned version uses the kick when an aligned lift still has at least 80 ms of road to the exit.

On that lift, the cable gives the car a 7–12% push on the next simulation tick, with more kick for a more centred arrival. The car continues along its release heading. The existing snap, suspension and engine pitch support the transient. The full boost, launch points and streak still wait for the wheel-checked exit. Regripping or interrupting input clears the push, and the same turn can spend it once.

Across 100 roads at four first-release timings, the median time to a 6% speed gain fell from 200 ms to 17 ms at the first cyan cue and from 100 ms to 17 ms after a 100 ms hold. At the later timings the verified boost already arrives quickly. All 100 scripted drives at each timing completed six bends and earned Overdrive in both builds. These runs verify the mechanical response and the opening route. Voluntary retries and whether the release feels more satisfying still call for human comparison.

## How to judge the next playtest

Play normal runs for a few minutes, then compare on roads 7 and 42. Record whether players reach launch two, try to keep the chain alive, notice the third launch from the kick and trail, and retry after the chain breaks. Watch whether getting one launch in the quick switch makes players commit to the second and whether they take another shot at the Gold Line after missing it. Those behaviors tell us whether the hook lasts after its first surprise.

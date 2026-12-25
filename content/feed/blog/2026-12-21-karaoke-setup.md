+++
title = "Karaoke"
path = "blog/karaoke-setup"
[taxonomies]
tags = ["karaoke", "self-hosting"]
+++

Over the last decade I've really enjoyed "Karaoke" nights with friends. I put Karaoke into quotes because it's not classic Karaoke, but a SingStar-equivalent, where a game shows the notes, listens to you sing and hands out points for hitting them. A few friends back in university had already been running events like this for a little while and it was always great fun. At some point I bought a few mics and started organizing the same, and now always do so for the Christmas and summer parties at work as well, same as last night.

This year everybody's phone was a microphone, nobody had to install anything and it went really well. Surprisingly so!

For years the setup was the same: a laptop plugged into a TV or projector running classic [UltraStar Deluxe](https://usdx.eu) or [Performous](https://performous.org), and my original SingStar microphones, two wired and two wireless ones, each pair hanging off a USB-A port. This still works well, but I always wanted it to be _better_, especially the stuff not related to the actual singing.

The song list was a stack of printed paper (always outdated), and people spent ages flipping through it. The queue was a handwritten sheet that somebody had to manage, which usually meant me, and nobody ever knew whose turn it was. The mics being how they are also meant dealing with the cables (two people had to stand somewhere closer to the computer) and batteries (I had spares ready and they last forever, but still).

Last year I wrote a small web app that put the song list and the queue on people's phones. That solved the paper problem, but it lived next to the game instead of talking to it, so somebody still had to pick every song by hand at the laptop and the UX around this is not great in all the apps.

I've always thought about putting everything directly on the phone, so let's do just that!

[UltraStar Play](https://ultrastar-play.com) is a newer take on the same idea (from the same folks as UltraStar iirc), built with Unity. It reads the same song format as UltraStar Deluxe, looks somewhat more modern and, most importantly for me, has a Companion app that turns a phone into a microphone. The catch is that this app only exists for Android, and "please install this APK" is not something I want to say to a room full of colleagues holding mulled wine. Also, I use iOS and even if an app existed for my platform, the sideloading story would be even weirder there.

So I replaced the app with a website. Guests scan a QR code, enter their playername, allow microphone access and that's it. On their phone they can then search and browse the song library, queue a song, join a song somebody else queued (before it starts), and sing directly into the phone when it's their turn.

![the song browser of the web app on a phone, with one artist expanded into a list of songs](/img/karaoke-songs.png)
![the queue with six upcoming songs, their singers and buttons to join them](/img/karaoke-queue.png)
![the mic screen telling the player that they are up next, with the cover of the song](/img/karaoke-mic.png)

The songs in these screenshots are the Creative Commons ones that come with UltraStar Play, our actual list looked a little different.

The game on the big screen still does everything it did before. It plays the song, shows lyrics and notes and does the scoring. As far as it's concerned a lot of Companion apps are connected.

# How it works

UltraStar Play's Companion app doesn't stream audio to the game, it detects the pitch itself and reports one note per beat. That's a few bytes a couple of times per second, so this works well over a mobile connection without anybody noticing a delay, especially since in my setup we're including a remote roundtrip until we get to talk to the laptop, more on that later.

The Companion protocol runs over UDP though, and browsers can't send UDP. So there's a small bridge running next to the game.

![a diagram: the phone's browser talks to the bridge over HTTPS and a WebSocket, and the bridge, on the laptop at the TV, talks to UltraStar Play over the Companion protocol and the REST API](/img/karaoke-architecture.svg)

For every phone that connects, the bridge opens one connection to the game and pretends to be a Companion app with that person's name. The game answers with a mic profile and later tells the phone when a song starts and where in the song it currently is. The phone estimates the song position from those reports, listens to the microphone, runs pitch detection for every beat that just finished and sends the result back. Since the scoring happens in the game, the pitch detection in the browser doesn't have to be the same one the game uses, it only has to be _good enough_. I saw quite a bit of variance here across devices, but exact scores really aren't that important. Everybody had fun regardless (I hope).

The second half is the game's REST API, which knows about songs, the queue, and player profiles. The bridge uses it to show the song library on the phones and to add entries to the game's own queue, so after each song the game simply starts the next one by itself, somebody just has to press enter, which we can probably patch away as well somehow.

That API has no authentication whatsoever, which is fine for something that's meant to be used locally only. The game only listens on localhost and the phones never talk to it directly. The bridge passes on a short list of things guests are allowed to do.

A big shoutout here goes to UltraStar Play _existing_ and being open source. There's no docs on the companion protocol, but the code of the companion app turned out to be super valuable here. Something something _self-documenting_...

# From the phone to the laptop/TV

Browsers only hand out microphone access to pages served over HTTPS, so "connect to this IP in the party Wi-Fi" wasn't really an option.

Luckily I already have the pieces for this. I wrote about them in [the post about my Nix setup](/blog/nix-setup): [Pangolin](https://github.com/fosrl/pangolin) runs on a small VPS and terminates TLS, my home server keeps an outgoing tunnel open to it, and all of my machines are in the same [Tailscale](https://tailscale.com) network. The laptop we used at the party is just one more machine in that network, albeit for some reason a Windows machine borrowed from my colleagues, but hey, that still just works.

So a request from a phone goes to the VPS and through the tailnet to the laptop standing next to the TV, wherever that happens to be. That sounds like a ridiculous detour for something that's three meters away from the person singing, but since only tiny messages travel that way, it didn't turn out to be an issue. The laptop needs some kind of internet connection and nothing else, no open ports and no cooperation from the network it's in (extra valuable when running this on the company wifi lol).

Everything else I publish this way sits behind a login, but party guests don't have accounts, so this one is open, and the bridge checks a party code instead which I just put into a printed QR code with the URL to the app so that nobody needs to worry about typing this in. The route also only exists for the party, I switch it off again the next day.

# The songs

A karaoke night is only as good as its song list. The obvious source for new songs is [USDB](https://usdb.animux.de), a huge community database of UltraStar song files, and [USDB Syncer](https://github.com/bohning/usdb_syncer) makes downloading from it super easy.

Old libraries rot though. Mine had inconsistent metadata, videos in formats that Unity's video player refuses to play (apparently playback support here also differs between macOS and Windows), and songs where notes and audio were desynced. So there were a few cleanup runs to normalize artist and title, convert videos, and a script that compares the notes of a song against the actual vocals to find out whether they still line up. Most songs were fine, some needed a fixed offset and a few had to go.

The most fun part were the songs that don't exist anywhere, because _of course_ people wish for those. [UltraSinger](https://github.com/rakuri255/UltraSinger) takes an audio file, separates the vocals, transcribes them and detects the pitch, and writes an UltraStar file. The transcribed lyrics are the weakest part of that, so my pipeline takes the real lyrics from [LRCLIB](https://lrclib.net) and lays them onto the notes UltraSinger detected. This works _surprisingly well_ for anything that's actually sung, even for German rap. It's not magic though, most songs need some manual cleanup and a listen-through, but going from "we don't have that" to a playable song in a few minutes still feels like black magic that wasn't possible a few years back.

# What still needs work

The part I was most worried about, the long way through the internet, was a non-issue. The bridge answered within a few milliseconds all night.

The weak spot were the phones. Connections dropped and came back far more often than I expected, for some phones every few seconds. Mostly that's invisible, but if a phone isn't connected at the moment its song starts, the game doesn't record anything for that singer and they end up without a score. That happened every now and then, and I don't know yet why. Phones are also not happy about keeping their screen and microphone on for hours, a few ran out of battery late during the evening.

Then there are things that only show up with real people. My "fair" queueing (trying to schedule upcoming songs in a way that no single person dominates) was "fair" (meaning not that great in practice), nobody understood why their song ended up where it did, and some entries stayed at the bottom for a very long time. I spent quite some time manually sorting the queue in the admin view on my phone. People missed their turn because nothing told them it was coming up. Some picked a joke name and regretted it two hours later when it was still on the TV. And at some point you want to end the evening, which is kinda hard if everybody can keep adding songs.

The phones also only take over until a song starts, the game itself is still driven from the laptop. Somebody has to press enter to get to the next song, and skipping or restarting one means walking over to the keyboard. That should move into the app as well, at least for whoever is hosting. Technically the same goes for searching and browsing the library together on the big screen or picking a random song, but we lived entirely off of the queue all night, so nobody missed those.

Also, it would be really cool to see if there's ways of getting more than four players into a song at the same time, that was a limit set by UltraStar Play.

All in all though it ran _surprisingly well_ for 7 hours with about a hundred performances. It was a fun night! I had the old USB SingStar mics in my bag, but turns out we didn't need them.

# The role of AI

I didn't write most of this code by hand. As is usually the case for projects like this (at least for me), is that there's not much planning ahead of time. I notice that I wanted to set something up two days before the Christmas party and the last deploy usually happens either right before or during (lol). In the past I built a song list and queue by hand, but integrating with the game's companion protocol very likely wouldn't have happened that way unfortunately. I get that these new times are a huge pain, but for this specific game played by humans, it was super empowering.

# Other things in this space

If you want to do something similar, there's a lot of good software around.

- [UltraStar Play](https://github.com/UltraStar-Deluxe/Play) of course. It's a modern free and open source singing game for desktop and mobile with a built-in song editor, the Companion app and an API and mod system that made all of the above possible. It also has a commercial continuation called [Melody Mania](https://melodymania.org), which is a nice way to support the people behind it.
- [AllKaraoke](https://allkaraoke.party) runs entirely in the browser and also uses phones as microphones. It plays YouTube videos and comes with its own song list, which makes it the easiest way to get started if you don't want to bring anything.
- [Nightingale](https://github.com/rzru/nightingale) turns the music you already have into karaoke. It separates vocals, finds or generates timed lyrics and scores your pitch, as a desktop app or self-hosted.
- [Singularity](https://github.com/Singularity-Game/Singularity) is a self-hosted singing game for the browser that plays UltraStar songs.

My bridge isn't public at the moment. It's very specific to my setup, from the pinned game version to the way it's reachable.

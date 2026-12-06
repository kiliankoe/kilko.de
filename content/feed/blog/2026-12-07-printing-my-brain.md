+++
title = "Printing my brain"
path = "blog/printing-my-brain"
[taxonomies]
tags = ["3d-printing", "diy"]
+++

I love good old rubber duck debugging. I've always noticed that problems start to (at least partially) solve themselves when you try and explain them to someone, be that a rubber duck, the new question form on StackOverlow (RIP) or nowadays the prompt field of the AI of your choice. Wanting an answer to that question is an entirely different topic, and thankfully sometimes not that necessary, which is why rubber duck debugging works.

Note: Technically everything in this post happened in 2023, but I've only now gotten around to actually writing this down.

I've thought for a while that it would be fun to have something more _specific_ to talk to, and what better than the thing that is doing the talking in the first place, a brain. I didn't want to print just any brain I could find online though, it had to be _my_ brain. Unfortunately it's not like you can just go ahead and get an MRI because you feel like it.

## Getting scanned

A few months later I came across a flyer looking for volunteers for a study. Nothing invasive, just lying in an MRI scanner for a good while and playing a game. The game consisted of eight slot machines, each of which wanted a specific button pressed, over and over again until the right button became pure habit. Every now and then "counterfeit casino chips" were in circulation and the button that used to be wrong was suddenly the right one. The study is about goal-directed behavior, so the interesting bit is which areas of the brain are busy when you act out of habit and which ones are when you actually have to think about it.

I asked them if it might be an option to get the data after the appointment. They were happy to send it, so I spent a few hours in the MRI. A week later I received a "NIfTI" file, which apparently is a common format for this kind of data.

The scanner runs different sequences, which is also why it sounds different every few minutes. During the study it took a rough image about every two seconds to see activity over time. The detailed anatomical image gets taken separately at the very end and takes several minutes for just the one. That's the one I got, 176 × 224 × 256 voxels aka cubic millimeters of my head.

![three slices through the MRI scan of my head, from the side, the front and the top](/img/brain-mri.jpg)

## From scan to mesh

The scan is a volume with a brightness value per voxel, a 3D printer wants a surface. I followed [this tutorial](https://www.youtube.com/watch?v=k1WIpwV-8lE), which goes into way more detail than I will here.

[3D Slicer](https://www.slicer.org/) opens the file and has an extension called SwissSkullStripper (seriously, what an amazing name) that removes everything that isn't brain. The first result was recognizably a brain, just a rather lumpy one.

![a rough, lumpy 3D model of a brain in 3D Slicer](/img/brain-slicer.jpg)

The tutorial thankfully goes into detail of how to clean this up, iirc some of that happened in Meshmixer.

## Printing

A brain is round on all sides, which is not great for printing. I ~~lobotimized myself~~ split it down the middle and printed both halves flat on the bed, no supports needed, and glued them together afterwards with some alignment pins for extra stability.

![the rough model next to one half of the final model in the slicer](/img/brain-halves.webp)

All of this was printed on a Bambu Lab X1C in plain PLA. First a test at 50% size in white.

![the small white test print in my hand, with a cat in the background](/img/brain-test-print.jpg)

And then the real thing at full size (click an image to zoom), in a slightly more fitting color.

![half of the full-size print next to a banana-shaped ruler labeled 'Banana for Scale'](/img/brain-banana.jpg) ![the full-size print sitting on a wooden table in the sun](/img/brain-table.jpg) ![the print held up against a window, some light shining through it](/img/brain-window.jpg)

I sent a few pictures to the researchers afterwards and they liked it so much that they were planning to buy a 3D printer themselves.

## Now what

It sits on my desk now. I can't say it has helped much with debugging though tbh.

The model is [on Printables](https://www.printables.com/model/831841-mri-brain-scan) and a few people have actually printed it. I consider those prints offsite backups should I need them.

At some point I'd like to reprint it with some space for a Raspberry Pi inside. Would be cool to deploy stuff to my brain.

![the print being rinsed under a running tap](/img/brain-washing.jpg)

Brainwashing is also an option now.

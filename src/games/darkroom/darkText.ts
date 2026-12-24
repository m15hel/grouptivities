// All the words in Squish Room: log lines, button labels and the ending card. Every log line is a
// short, present-tense sentence with a capital letter and an ending period. Nothing here is scary or scolding.

import type { RoomText } from "./darkTypes";

export const ROOM_TEXT: RoomText = {
  start: "It is dim and quiet. Something small is cold.",

  buttonLabels: {
    gather: "Look for sticks",
    light: "Light the fire",
    feed: "Feed the fire",
    snack: "Share a snack",
    sparkle: "Polish a shiny",
    hug: "Group hug",
    saw: "Saw some planks",
    build: "Build the cabin",
    lantern: "Hang a lantern",
  },

  resourceLabels: {
    sticks: "Sticks",
    warmth: "Warmth",
    snacks: "Snacks",
    shinies: "Shinies",
    hugs: "Hugs",
    planks: "Planks",
  },

  notEnough: {
    gather: "The sticks are still settling. The room waits.",
    light: "Not enough sticks for a fire yet. The room waits.",
    feed: "The fire would like a few more sticks. The room waits.",
    snack: "The snack bowl is a bit empty. The room waits.",
    sparkle: "No shinies to spare right now. The room waits.",
    hug: "The hug needs a few more hugs first. The room waits.",
    saw: "The saw is still warming up. The room waits.",
    build: "The cabin needs a few more planks. A friend is patient.",
    lantern: "The lantern wants a bit more warmth. The room waits.",
  },

  pressed: {
    gather: [
      "The sticks are a bit damp, but they will do.",
      "A stick turns up under a very flat rug.",
      "You find two sticks and one suspicious twig.",
      "The floor gives up a few sticks, politely.",
      "You pat the corners and the sticks come out.",
      "A stick rolls over and says hello.",
    ],
    light: [
      "A spark, a puff, and the fire says hello.",
      "The sticks crackle into a small, happy fire.",
      "The fire wakes up and stretches its fingers.",
      "A little flame climbs the sticks and waves.",
      "The dark takes one step back, just to be nice.",
    ],
    feed: [
      "The fire gobbles the sticks and glows brighter.",
      "The flames do a happy little wiggle.",
      "The fire pops once, which means thank you.",
      "The room gets a notch toastier.",
      "The fire hums while it chews.",
      "Another stick goes in. The warmth goes up.",
    ],
    snack: [
      "Everyone gets a crumb and a very serious nibble.",
      "The snack disappears faster than it arrived.",
      "Crunch, crunch! The room smells like toast.",
      "A snack is shared, mostly evenly.",
      "Someone says thank you with their mouth full.",
      "The snack makes the whole room feel rounder.",
    ],
    sparkle: [
      "The shiny gets a polish and a proud little wink.",
      "A shiny glints and throws a star at the wall.",
      "Rub, rub, rub! The shiny hums with joy.",
      "The shiny is now the shiniest it has ever been.",
      "Tiny sparkles dance across the ceiling.",
      "The room blinks, dazzled, then smiles.",
    ],
    hug: [
      "Everyone squishes in. It is extremely soft.",
      "A group hug forms, with a few extra elbows.",
      "The hug goes round and round and gets warmer.",
      "Arms, paws and flippers all squeeze at once.",
      "The whole room goes squish, in a good way.",
      "A big hug, and nobody wants to be the first to let go.",
    ],
    saw: [
      "Zzz, zzz! Puppy holds the plank and supervises.",
      "Seal saws a little, then claps at the sawdust.",
      "Otter hums the sawing song and the plank joins in.",
      "Glowy lights the line so the cut is straight-ish.",
      "A plank falls off the pile, and everyone cheers anyway.",
      "Saw, saw, saw! The planks smell like warm pine.",
    ],
  },

  arrive: {
    glowy: "A tiny glowing blob rolls out of the shadows and sits by the flames.",
    puppy: "A puppy with one floppy ear trots in, tail going tap tap tap.",
    seal: "A seal slides across the floor on its belly, very proud of itself.",
    otter: "An otter floats in holding hands with nobody, then holds yours.",
  },

  followUp: {
    glowy: "Glowy hums, and you feel hum-shaped.",
    puppy: "Puppy brings back a stick that is clearly not a stick.",
    seal: "Seal claps twice and waits for a review.",
    otter: "Otter trades you a pebble for a smile. Fair enough.",
  },

  idle: {
    glowy: [
      "Glowy hums a note and the walls hum back.",
      "Glowy glows a little pinker for no reason.",
      "Glowy rolls in a slow circle, leaving warm spots.",
      "Glowy dims, brightens, and dims. It is breathing.",
      "Glowy lights up the corner where the dust bunnies sleep.",
      "Glowy tries to glow in rhythm with the fire.",
      "Glowy leans on you. You are slightly lit now.",
      "Glowy hums a lullaby to a sleepy stick.",
    ],
    puppy: [
      "Puppy drops a stick at your feet and stares.",
      "Puppy chases its own tail and almost wins.",
      "Puppy wags so hard the whole back half wiggles.",
      "Puppy sniffs the corner and finds a very good smell.",
      "Puppy flops down with a happy thump.",
      "Puppy fetches a stick, then fetches it again.",
      "Puppy's floppy ear flips inside out and stays that way.",
      "Puppy barks once at the fire, friendly.",
    ],
    seal: [
      "Seal claps. Nobody asked, but it was lovely.",
      "Seal slides from one end of the room to the other.",
      "Seal balances a shiny on its nose, briefly.",
      "Seal barks a tiny bark and looks pleased.",
      "Seal flops over for a belly rest.",
      "Seal claps along with the crackling fire.",
      "Seal wiggles forward, a very slow victory lap.",
      "Seal gives a bow that is mostly a tumble.",
    ],
    otter: [
      "Otter floats past, holding a stick like a tiny oar.",
      "Otter trades a pebble for a button. Both are happy.",
      "Otter rolls onto its back and drifts by the fire.",
      "Otter hums while sorting the shinies by mood.",
      "Otter cracks a snack on its tummy. It is very proud.",
      "Otter floats in a slow loop, never in a hurry.",
      "Otter hands you a leaf. It is a gift.",
      "Otter tucks a shiny into its pocket for later.",
    ],
  },

  buildingOpens: "The friends huddle up. Glowy has an idea about a cabin.",

  buildLabels: ["Lay out a blanket", "Raise a lamp post", "Make a bench", "Stack the cabin walls", "Lift the cabin roof"],

  buildDone: [
    "The blanket is down. Puppy turns three circles and sits.",
    "The lamp post stands tall. Glowy leans on it, glowing.",
    "The bench is done. Seal slides on and claps for it.",
    "The cabin walls go up. Otter pokes a window, delighted.",
    "The roof is on! The cabin is done and everyone cheers.",
  ],

  lanternsOpen: "The cabin is cozy. Otter whispers about lantern night.",

  lanternDone: [
    "The first lantern swings, and Puppy tries to catch the light.",
    "Two lanterns now, and Glowy hums to make them blush.",
    "Three lanterns bob in the dark like tiny moons.",
    "Four lanterns hang, and Seal claps so hard the cabin wiggles.",
    "The fifth lantern is hung and the whole clearing glows.",
  ],

  fireLit: "The fire is lit. The shadows get soft and round.",
  fireFell: "The fire sinks a little lower and yawns.",
  fireOut: "The fire is just embers, and the room is patient.",
  away: "You were gone a while. The friends kept busy.",
  ending: "Everyone gathers at the cabin. The lanterns glow all around.",
  endingTitle: "Lantern Night at the Cabin",
  endingNote: "Four friends, one cozy cabin and five glowing lanterns. Thank you for the squishing.",
};

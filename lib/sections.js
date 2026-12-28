'use strict';

// The six things a beginner needs from a project. Same order everywhere.
const SECTIONS = [
  {
    id: 'about',
    title: 'What it does',
    why: "Without a short description, people can't tell if the project is right for them.",
    question: "Hi! I'm new here and I'm not sure what this project does. Could you add a short description near the top of the README saying what it is and who it's for? Thanks!",
  },
  {
    id: 'install',
    title: 'Install steps',
    why: "People can't try the project if they don't know what to install first.",
    question: "Hi! I'd like to try this project but I can't find the install steps. Could you add how to set it up (and anything I need first, like Python or Node) to the README? Thanks!",
  },
  {
    id: 'run',
    title: 'How to run / use it',
    why: "People can install it but still get stuck if they don't know how to start or use it.",
    question: "Hi! I've installed the project but I'm not sure how to run or use it. Could you add a short example to the README showing how to start it and what it should look like? Thanks!",
  },
  {
    id: 'contribute',
    title: 'How to contribute',
    why: "People who want to help won't know how to send a fix or an idea.",
    question: "Hi! I'd like to help with this project but I'm not sure how. Could you point me to a CONTRIBUTING.md file or add a short note in the README on how to send a fix? Thanks!",
    fileTip: "Many projects keep this in a separate CONTRIBUTING.md file. Check the repo files first — if it's there, you don't need to ask.",
  },
  {
    id: 'help',
    title: 'Where to get help',
    why: "If someone gets stuck, they won't know where to ask.",
    question: "Hi! If I get stuck using this project, where should I ask? Could you add where to get help (issues, chat, etc.) to the README? Thanks!",
  },
  {
    id: 'license',
    title: 'License',
    why: "Without a license, people don't know if they're allowed to use or share the code.",
    question: "Hi! Could you add a license (or point to a LICENSE file) so I know how this project can be used? Thanks!",
    fileTip: "Many projects keep this in a separate LICENSE file. Check the repo files first — if it's there, you don't need to ask.",
  },
];

module.exports = { SECTIONS };

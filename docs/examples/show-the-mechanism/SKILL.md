---
name: Show the mechanism
description: Use a cause, a visible change and a concluding comparison to explain a physical process.
examples:
  - Turn an explanation into a 3D video
  - Animate a scientific diagram
  - Show how a mechanism works in 3D
---

# Show the mechanism

Choose a single relationship the viewer should understand. Make it visible in a short, silent demonstration. Use a spoken-style sentence to introduce the answer.

1. Show the starting arrangement and name the parts. Use one color per role.
2. Change just one thing and direct attention to the result. Keep the view steady while it changes.
3. End with the comparison that answers the question. Name any simplifying assumption that could change the conclusion.

Use real units only if given or justified. Keep labels distinct and objects clear of the frame. When the requested process would mislead in a simple diagram, explain the limitation. Use the requested output format when possible. Treat the example below as an illustration of structure. Adapt the subject and wording to the new question.

## Worked example

```olympus-scene
{
  "title": "Why a gap stops the signal",
  "shots": [
    {
      "seconds": 3, "view": "front",
      "caption": "A pulse travels down a row of connected links. The relay in the middle passes it along.",
      "objects": [
        {"shape":"box","color":"slate","size":0.45,"at":[-2,0,0],"label":"Start"},
        {"shape":"box","color":"slate","size":0.45,"at":[0,0,0],"label":"Relay"},
        {"shape":"box","color":"slate","size":0.45,"at":[2,0,0],"label":"End"},
        {"shape":"sphere","color":"gold","size":0.20,"at":[-2,0,0.7],"to":[2,0,0.7],"label":"Pulse"}
      ]
    },
    {
      "seconds": 3, "view": "front",
      "caption": "Move the middle relay out of the chain. The two end links stay in place.",
      "objects": [
        {"shape":"box","color":"slate","size":0.45,"at":[-2,0,0],"label":"Start"},
        {"shape":"box","color":"slate","size":0.45,"at":[0,0,0],"to":[0,1.55,0],"label":"Relay"},
        {"shape":"box","color":"slate","size":0.45,"at":[2,0,0],"label":"End"}
      ]
    },
    {
      "seconds": 4, "view": "front",
      "caption": "Now the pulse reaches a gap. With no relay to pass it on, the pulse never reaches the end.",
      "objects": [
        {"shape":"box","color":"slate","size":0.45,"at":[-2,0,0],"label":"Start"},
        {"shape":"box","color":"slate","size":0.45,"at":[0,1.55,0],"label":"Relay"},
        {"shape":"box","color":"slate","size":0.45,"at":[2,0,0],"label":"End"},
        {"shape":"sphere","color":"gold","size":0.20,"at":[-2,0,0.7],"to":[-1,0,0.7],"label":"Pulse"}
      ]
    }
  ]
}
```

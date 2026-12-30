**1. Which tool and which model did you use?**

OpenCode desktop app with the model DeepSeek V4.1 Flash.
Model link: https://huggingface.co/deepseek-ai/DeepSeek-V4.1-Flash-1214

**2. Which prompt helped you the most, and why?**

this is the main part of it

```
this isnt good. its just searching for words, it doesnt understand anything
im thinking they just paste the github project link and it gets the readme by itself. then ai explains the project in simple words, tells whats missing and what to ask
also show real things from github like when it was last updated and easy tasks for beginners with links 
```

This changed the whole tool. before this we had to paste the readme and it only searched for words.



**3. When was the AI wrong? How did you find out, and what did you do?**

similar questions were wrong. i tested TheAlgorithms/Python(and other repo links) and under install steps it showed an issue that has nothing to do with installing. so the instructions were made stricter, pick only issues that ask the same thing and if there are none say no similar questions found
later it also showed links of other tools as docs links
I found this while testing, I clicked on theissue link...it was wrong

**4. Which important decision did you make yourself, and why?**

i decided to use ai inside the tool and not only word rules.The first plan had no ai. with word rules, a line like 'it can help with something' was found for where to get help. thats wrong. so the word rules were kept as a backup if the ai fails
def greet(name):
    message = "hello " + name
    return message


for who in ("a", "b"):
    print(greet(who))

FROM gradle:8.12-jdk21 AS build
WORKDIR /src
COPY build.gradle settings.gradle ./
COPY src ./src
RUN gradle --no-daemon -q bootJar

FROM eclipse-temurin:21-jre
COPY --from=build /src/build/libs/app.jar /app.jar
# 힙은 run.sh 가 JAVA_OPTS 로 정한다. GC는 JVM 기본 선택을 그대로 둔다(1코어 컨테이너는 Serial 이 골라질 수 있음).
ENTRYPOINT ["sh", "-c", "exec java $JAVA_OPTS -jar /app.jar"]

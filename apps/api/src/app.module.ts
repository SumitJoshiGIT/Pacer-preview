import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { DatabaseModule } from './database/database.module';
import { QueueModule } from './queue/queue.module';
import { HealthModule } from './health/health.module';
import { UserModule } from './user/user.module';
import { ProjectModule } from './project/project.module';
import { TaskModule } from './task/task.module';
import { FileModule } from './file/file.module';
import { ReportModule } from './report/report.module';
import { NotificationModule } from './notification/notification.module';
import { PaymentModule } from './payment/payment.module';
import { OrgModule } from './org/org.module';
import { GithubModule } from './github/github.module';
import { GraphModule } from './graph/graph.module';
import { RetrievalModule } from './retrieval/retrieval.module';
import { ConversationModule } from './conversation/conversation.module';
import { SlackModule } from './slack/slack.module';
import { LlmConfigModule } from './llm-config/llm-config.module';
import { TeamModule } from './team/team.module';
import { InvitationModule } from './invitation/invitation.module';
import { RoleModule } from './role/role.module';
import { NestModule } from '@nestjs/common';

@Module({
  imports: [
    DatabaseModule,
    QueueModule,
    HealthModule,
    UserModule,
    ProjectModule,
    TaskModule,
    FileModule,
    ReportModule,
    NotificationModule,
    PaymentModule,
    OrgModule,
    GithubModule,
    GraphModule,
    RetrievalModule,
    ConversationModule,
    SlackModule,
    LlmConfigModule,
    TeamModule,
    InvitationModule,
    RoleModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {};

//implements NestModule {
  // configure(consumer: MiddlewareConsumer) {
  //   consumer.apply(LoggerMiddleware).forRoutes('*');
  // }
//}

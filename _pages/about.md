---
layout: about
title: about
permalink: /
subtitle: Undergraduate researcher, <a href='https://www.gachon.ac.kr/'>Gachon University</a>. Test-time adaptation, domain generalisation, gaze estimation.

profile:
  align: right
  # Add your photo as assets/img/prof_pic.jpg, then uncomment the next line.
  # image: prof_pic.jpg
  image_circular: true # crops the image to make it circular
  more_info: >
    <p>김영한 (Younghan Kim)</p>
    <p>Visual AI Lab, Gachon University</p>
    <p>Seongnam, Republic of Korea</p>

selected_papers: true # includes a list of papers marked as "selected={true}"
social: true # includes social icons at the bottom of the page

announcements:
  enabled: true # includes a list of news items
  scrollable: true # adds a vertical scroll bar if there are more than 3 news items
  limit: 5 # leave blank to include all the news in the `_news` folder

latest_posts:
  enabled: true
  scrollable: true # adds a vertical scroll bar if there are more than 3 new posts items
  limit: 3 # leave blank to include all the blog posts
---

Hi, I'm **Younghan Kim**, an undergraduate researcher in the Visual AI Lab at Gachon University, studying Computer Science with a double major in Artificial Intelligence.

I work on **test-time and continual adaptation, domain generalisation, and federated learning** for vision models that operate under deployment constraints.

My research questions come from failures I observed in deployed systems. Before and alongside my studies I spent about six years in industry, most recently as a researcher at VisualCamp, an eye-tracking SDK vendor. A commercial gaze estimator degraded on users at an overseas exhibition, and mobile deployment ruled out fine-tuning; that constraint led me to [domain generalisation for gaze estimation](https://arxiv.org/abs/2408.16964). A later in-cabin project for an automotive client performed well domestically but degraded at the client's European site, which led me to continual test-time adaptation.

I am interested in what breaks when a model must keep working after it ships, and in whether the quantities we report are capable of registering that failure.

---

안녕하세요, 가천대학교 Visual AI Lab의 학부 연구생 **김영한**입니다. 컴퓨터공학과 인공지능을 복수전공하고 있습니다.

배포 환경의 제약 아래에서 동작하는 비전 모델의 **테스트 시간 적응과 연속 적응, 도메인 일반화, 연합 학습**을 연구합니다. 연구 질문은 대부분 산업 현장에서 직접 겪은 실패에서 출발했습니다. 해외 현장에서 성능이 떨어진 시선 추정 모델을 다시 학습시킬 수 없었던 경험이 도메인 일반화로, 국내에서 검증한 차량용 모델이 유럽 현장에서 무너진 경험이 연속 테스트 시간 적응으로 이어졌습니다.

이 블로그에는 논문 리뷰와 연구 노트를 한국어와 영어로 올립니다.

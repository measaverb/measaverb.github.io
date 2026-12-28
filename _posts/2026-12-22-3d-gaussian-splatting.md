---
layout: distill
title: 3D Gaussian Splatting의 개념과 이해
description: 3D Gaussian Splatting이 장면을 표현하고, 그리고, 학습하는 방법을 직관부터 디테일까지 차례로 살펴봅니다.
tags: ko 3dgs
categories: research-notes
giscus_comments: false
date: 2026-12-22 09:00:00+0900

authors:
  - name: Younghan Kim
    url: "https://measaverb.github.io"
    affiliations:
      name: Gachon University

bibliography: 3d-gaussian-splatting.bib

# 아래 이름은 본문 제목과 글자까지 같아야 목차 링크가 동작합니다.
# 제목에 마침표, 쌍점, 괄호를 넣으면 링크가 어긋날 수 있습니다.
toc:
  - name: 3D Gaussian Splatting 예시
  - name: 직관적 이해
    subsections:
      - name: Novel View Synthesis
      - name: 3D Gaussian의 형태
  - name: 전체 그림
    subsections:
      - name: Gaussian의 파라미터
      - name: 학습 파이프라인
  - name: 깊이 보기
    subsections:
      - name: 파라미터와 Covariance Matrix
      - name: Jacobian으로 근사하는 Projection
      - name: Alpha Compositing
      - name: Tile Rasterisation
      - name: Backward Pass의 메모리 절약
      - name: Loss
      - name: Densification
  - name: 한계와 정리
---

<link rel="stylesheet" href="{{ '/assets/figures/3d-gaussian-splatting/figures.css' | relative_url | bust_file_cache }}">

사진 여러 장만으로 아무도 찍지 않은 자리에서 본 장면을 만들어 낼 수 있을까요? 3D Gaussian Splatting(3DGS)<d-cite key="kerbl2023gaussian"></d-cite>은 장면을 흐릿한 타원체 수백만 개로 표현해서 새로운 장면을 만들어냅니다. 이 글에서는 그 타원체가 무엇이고 어떻게 화면에 그려지는지, 그리고 어떻게 학습되는지를 설명하도록 하겠습니다.

## 3D Gaussian Splatting 예시

먼저 결과부터 보겠습니다. Figure 1은 제가 직접 찍은 사진으로 학습한 장면입니다. A4 용지 상자 위에 텀블러를 올려놓고 둘레를 돌며 사진을 찍은 뒤 학습했습니다.

<figure class="l-body gs-fig" id="fig-capture" data-src="{{ '/assets/figures/3d-gaussian-splatting/tumbler.bin' | relative_url | bust_file_cache }}" data-still="{{ '/assets/figures/3d-gaussian-splatting/tumbler.webp' | relative_url | bust_file_cache }}" data-size="5.1MB">
  <figcaption><b>Figure 1</b> 직접 학습한 장면입니다. 버튼을 누르면 같은 Gaussian을 세 가지 방식으로 그립니다. 타원체는 Gaussian을 불투명하게 칠한 것이고 중심점은 각 Gaussian의 중심 위치만 찍은 것입니다. 드래그하면 보는 방향이 바뀌고 물체를 누르면 그곳을 확대합니다.</figcaption>
  <script src="{{ '/assets/figures/3d-gaussian-splatting/capture.js' | relative_url | bust_file_cache }}"></script>
</figure>

3D로 보기를 누른 뒤 타원체로 바꿔 보면 장면이 크고 작은 타원체로 이루어진 것이 보입니다. 이 타원체 하나하나가 3D Gaussian입니다. 다시 렌더링으로 돌아오면 타원체들의 경계는 거의 보이지 않습니다.

## 직관적 이해

### Novel View Synthesis

Novel view synthesis는 여러 장의 사진과 각 사진에 대하여 카메라가 어디에서 어느 쪽을 보고 있는지에 대한 값(카메라 포즈)이 주어졌을 때, 찍지 않은 시점의 이미지를 만드는 문제입니다.

이 문제를 풀 때는 장면을 만들어 두고 사진을 찍은 바로 그 시점에서 렌더링을 합니다. 결과가 실제 사진과 다르면 장면을 고치고, 모든 사진과 잘 맞을 때까지 반복하면 그 사이의 시점 혹은 보지 못한 시점에서도 그럴듯한 이미지가 나오리라고 기대할 수 있습니다.

이 문제를 풀기 위하여 여러가지 방법론들이 제시되었는데요, 정보의 저장 위치로 구분할 수 있습니다. NeRF<d-cite key="mildenhall2020nerf"></d-cite>는 장면을 신경망 안에 담는 형태입니다. 위치와 보는 방향을 신경망에 넣으면 그 자리의 색과 밀도를 출력하는 함수를 학습하므로, 장면에 대한 정보가 신경망 내에 있다고 볼 수 있습니다(implicit). 반면, 3DGS는 장면을 Gaussian의 목록으로 직접 나열합니다(explicit). 어디에 어떤 색의 Gaussian이 있는지 바로 볼 수 있습니다.

이 두 방법의 차이는 렌더링 속도에서 크게 드러납니다. NeRF로 픽셀 하나를 그리려면 광선을 따라 여러 점을 찍고 점마다 신경망을 계산해야 합니다. 광선 하나에 신경망을 수백 번 부르는 데다, 아무것도 없는 빈 공간에도 점을 찍게 됩니다. 3DGS는 방향이 반대입니다. Gaussian을 하나씩 화면에 던져(splat) 닿는 픽셀에만 색을 칠합니다. 빈 공간에는 Gaussian이 없으니 계산하지 않게 됩니다.

NeRF 계열의 Mip-NeRF 360<d-cite key="barron2022mipnerf360"></d-cite>은 품질이 가장 좋은 축에 들던 방법입니다. 3DGS 논문이 보고한 Mip-NeRF 360 데이터셋의 평균을 보면 이 방법은 1초에 0.06장을 그리고 3DGS는 134장을 그립니다. 동일한 GPU가 아니므로 엄밀한 비교는 아니지만 2,000배가 넘는 차이입니다. 그러면서도 정확도를 나타내는 PSNR은 27.69와 27.21로 비슷합니다.

### 3D Gaussian의 형태

3D Gaussian은 공간에 떠 있는 흐릿한 타원체라고 생각할 수 있습니다. 중심이 가장 진하고 멀어질수록 옅어집니다.

$$
G(x) = \exp\left( -\frac{1}{2} (x - \mu)^\top \Sigma^{-1} (x - \mu) \right)
$$

$$\mu$$는 중심의 위치이고, covariance matrix $$\Sigma$$는 타원체의 크기와 방향을 정합니다. 확률분포로 쓰는 Gaussian과 달리 앞에 붙는 정규화 상수가 없어서 중심의 값이 항상 1입니다. 여기에 opacity를 곱하면 그대로 중심의 불투명도가 됩니다.

중심에서 $$1\sigma$$ 떨어진 곳의 값은 $$e^{-1/2} \approx 0.61$$이고, $$3\sigma$$ 떨어진 곳은 $$e^{-9/2} \approx 0.011$$입니다. $$3\sigma$$ 바깥은 거의 보이지 않으므로, 저자들이 공개한 [학습 코드](https://github.com/graphdeco-inria/gaussian-splatting)와 [rasteriser 코드](https://github.com/graphdeco-inria/diff-gaussian-rasterization)(이하 공식 구현)에서도 이 거리를 Gaussian의 경계로 사용합니다.

모양이 자유롭기 때문에 타원체만으로 장면을 만들 수 있습니다. 한 축을 줄이면 납작한 원반이 되어 벽이나 책상 같은 **면**을 덮을 수 있고, 두 축을 줄이면 바늘처럼 가늘어져 나뭇가지나 전선 같은 **선**을 그릴 수 있습니다. Figure 2의 버튼으로 모양을 바꿀 수 있습니다.

<figure class="l-body gs-fig" id="fig-gaussian">
  <figcaption><b>Figure 2</b> 흐린 색은 화면에 그려지는 Gaussian이고 선은 중심에서 \(1\sigma\), \(3\sigma\)만큼 떨어진 타원체입니다. \(3\sigma\)에서는 불투명도가 중심의 약 1%로 떨어집니다. Scale은 세 축의 길이를, rotation은 축의 방향을 정합니다.</figcaption>
  <script src="{{ '/assets/figures/3d-gaussian-splatting/gaussian.js' | relative_url | bust_file_cache }}"></script>
</figure>

실제 장면에서도 이런 모양을 볼 수 있습니다. Figure 1을 타원체로 바꾸고 텀블러를 확대해 보면, 매끈한 옆면은 세로로 길쭉한 타원체들이 덮고 있고, 아래쪽 이음매에는 작고 납작한 타원체들이 띠를 이루고 있습니다.

## 전체 그림

### Gaussian의 파라미터

Gaussian의 형태는 다섯 가지 파라미터로 정해집니다.

| 파라미터 | 기호    | 개수 | 의미                                             |
| -------- | ------- | ---- | ------------------------------------------------ |
| Location | $$\mu$$ | 3    | 중심 위치                                        |
| Scale    | $$s$$   | 3    | 세 축의 길이                                     |
| Rotation | $$q$$   | 4    | 축의 방향 (quaternion)                           |
| Opacity  | $$o$$   | 1    | 중심에서의 불투명도                              |
| Colour   | SH 계수 | 48   | 보는 방향에 따라 변하는 색 (spherical harmonics) |

앞의 네 가지는 위치, 모양, 진하기를 정하는 파라미터입니다. 약간 궤가 다른 색에 관한 파라미터를 직관적으로 이해하기 위하여 예시를 들자면, 반짝이는 컵을 보면서 고개를 움직이면 반짝이는 부분이 따라 움직입니다. 같은 자리라도 보는 방향에 따라 색이 달라지므로, RGB 세 숫자로는 이런 표면을 표현할 수 없습니다. 그러므로, 색은 방향의 함수 형태여야 합니다.

3DGS는 이 함수를 spherical harmonics(SH)로 나타냅니다. Fourier 급수가 주기 함수를 sin과 cos의 합으로 쓰듯이, SH는 방향의 함수를 정해진 기저 함수 $$Y_{\ell m}$$의 합으로 씁니다. 각 기저에 곱하는 계수 $$k_{\ell m}$$을 학습합니다.

$$
c(d) = \sum_{\ell=0}^{L} \sum_{m=-\ell}^{\ell} k_{\ell m} \, Y_{\ell m}(d)
$$

$$d$$는 보는 방향이고 $$L$$은 최대 차수입니다. 0차 기저는 상수라서 어느 방향에서나 같은 색을 냅니다. 차수가 올라갈수록 방향에 따라 빠르게 변하는 색까지 표현합니다. $$L$$차까지 쓰면 계수가 채널마다 $$(L+1)^2$$개입니다. 공식 구현의 기본값인 3차에서는 16개이고 RGB 세 채널을 합치면 48개입니다. 나머지 파라미터 11개를 더해 **Gaussian 하나는 59개의 파라미터**로 이루어집니다.

<figure class="l-body gs-fig" id="fig-color">
  <figcaption><b>Figure 3</b> 반짝이는 표면은 보는 방향에 따라 색이 달라집니다. SH 0차는 RGB 하나와 같아서 어느 방향에서나 같은 색이고, 차수를 올릴수록 반짝임을 더 비슷하게 따라갑니다. 다만 반짝임의 폭이 좁으면 3차로도 부족합니다.</figcaption>
  <script src="{{ '/assets/figures/3d-gaussian-splatting/color.js' | relative_url | bust_file_cache }}"></script>
</figure>

### 학습 파이프라인

먼저 COLMAP<d-cite key="schoenberger2016sfm"></d-cite>으로 Structure-from-Motion(SfM)을 돌립니다. 여러 사진에 함께 찍힌 feature를 짝지어 카메라 포즈를 구하는 과정인데, 이때 우리가 원하는 장면의 3차원 점도 듬성듬성(sparse)하게 얻을 수 있습니다. 이 점마다 Gaussian을 하나씩 놓으면 Gaussian의 initialisation입니다. 색은 점의 색을 그대로 쓰고 크기는 가장 가까운 세 점까지의 평균 거리로 정합니다. 모양은 공이고 opacity는 0.1입니다.

그다음부터는 같은 일을 반복합니다. 학습 시점 하나를 골라 Gaussian을 렌더링합니다. 같은 시점의 사진과 비교해 loss를 구하고 backpropagation으로 파라미터를 고칩니다. 공식 구현은 기본으로 30,000번 반복합니다. 신경망은 어디에도 없습니다. 딥러닝에서는 미분과 optimiser를 가져왔고 학습하는 대상은 Gaussian의 파라미터 자체입니다.

이 반복이 돌아가려면 렌더링을 미분할 수 있어야 합니다. 뒤에서 볼 projection과 alpha compositing은 모두 미분 가능한 식이라서 픽셀에서 생긴 오차가 Gaussian의 위치와 모양까지 거슬러 올라갑니다. 다만 gradient는 이미 있는 Gaussian을 옮기고 늘이고 줄일 뿐입니다. Gaussian의 개수를 바꾸는 일은 **densification**이라는 별도의 단계가 맡습니다. 매 iteration이 아니라 100번에 한 번씩 끼어듭니다.

SH의 차수도 처음부터 다 쓰지 않습니다. 0차만으로 시작해 1,000번마다 한 차수씩 올립니다. 사진이 한쪽 방향에 몰려 있으면 기본색부터 엉뚱하게 학습될 수 있어서입니다.

<figure class="l-body gs-fig" id="fig-pipeline">
  <figcaption><b>Figure 4</b> 3DGS의 학습 과정입니다. 위쪽 준비 단계는 한 번만 거치고 아래쪽 학습 단계는 iteration마다 반복합니다. 매번 학습 시점 하나를 골라 렌더링하고 같은 시점의 사진과 비교하고, 이 loss function 기반으로 gradient가 거꾸로 흘러 Gaussian의 파라미터를 고칩니다.</figcaption>
  <script src="{{ '/assets/figures/3d-gaussian-splatting/pipeline.js' | relative_url | bust_file_cache }}"></script>
</figure>

## 깊이 보기

### 파라미터와 Covariance Matrix

$$\Sigma$$는 $$3 \times 3$$ 대칭 행렬이라 숫자 여섯 개로 정해집니다. 그 여섯 개를 바로 학습하면 간단할 것 같지만 covariance는 positive semi-definite여야 합니다. 어느 방향으로 재도 분산이 0 이상이어야 한다는 조건입니다. 단순 Gradient descent는 covariance 조건을 따지지 않으므로, 문제가 생길 수 있습니다. 2차원에서 예를 들어 보겠습니다.

$$
\begin{bmatrix} 1 & 0 \\ 0 & 0.01 \end{bmatrix}
\;\longrightarrow\;
\begin{bmatrix} 1 & 0.2 \\ 0.2 & 0.01 \end{bmatrix}
$$

왼쪽은 길쭉한 타원을 나타내는 정상적인 covariance입니다. 오른쪽은 비대각 성분이 0.2 움직였을 뿐인데 행렬식이 $$0.01 - 0.04 = -0.03$$으로 음수입니다. 분산이 음수인 방향이 생겨서 이 행렬은 타원을 나타낼 수 없습니다.

그래서 3DGS는 $$\Sigma$$를 직접 학습하지 않고 회전 $$R$$과 크기 $$S$$로 나눕니다.

$$
\Sigma = R S S^\top R^\top
$$

$$S$$는 세 축의 표준편차 $$s$$를 대각선에 놓은 행렬이고 $$R$$은 quaternion $$q$$로 만든 회전 행렬입니다. 공을 $$S$$로 늘인 다음 $$R$$로 돌렸다고 읽으면 됩니다. 이렇게 만든 $$\Sigma$$는 어떤 벡터 $$v$$에 대해서도 다음을 만족합니다.

$$
v^\top \Sigma v = \lVert S^\top R^\top v \rVert^2 \ge 0
$$

$$R$$과 $$S$$가 어떻게 바뀌어도 항상 올바른 covariance가 나온다는 뜻입니다. Figure 5에서 두 방법을 비교해 보세요.

<figure class="l-body gs-fig" id="fig-covariance">
  <figcaption><b>Figure 5</b> 2차원 covariance를 두 가지 방법으로 바꿔 봅니다. \(\Sigma\)의 숫자를 직접 움직이면 타원이 깨질 때가 있습니다. 빨간 부채꼴은 분산이 음수가 된 방향입니다. \(S\)와 \(R\)로 만들면 값을 어떻게 움직여도 타원이 나옵니다. 윤곽선은 \(3\sigma\)이고, 2차원이라 회전은 quaternion 대신 각도 \(\theta\) 하나로 나타냈습니다.</figcaption>
  <script src="{{ '/assets/figures/3d-gaussian-splatting/covariance.js' | relative_url | bust_file_cache }}"></script>
</figure>

파라미터마다 지켜야 할 범위도 있습니다. 3DGS는 범위를 벗어날 때마다 고치는 대신, 제한이 없는 값을 저장해 두고 쓸 때 변환합니다.

| 파라미터 | 지켜야 할 조건        | 저장한 값에 적용하는 함수 |
| -------- | --------------------- | ------------------------- |
| Scale    | 0보다 커야 함         | exp                       |
| Opacity  | 0과 1 사이            | sigmoid                   |
| Rotation | quaternion의 길이가 1 | 정규화                    |

Scale에 exp를 쓰면 저장한 값이 log이므로 같은 크기로 갱신할 때 같은 비율로 커지거나 작아집니다. 작은 Gaussian과 큰 Gaussian을 같은 학습률로 다룰 수 있습니다.

### Jacobian으로 근사하는 Projection

이제 3차원의 Gaussian을 화면으로 옮길 차례입니다. Perspective projection이 걸림돌입니다. 멀리 있는 것이 작게 보이려면 깊이로 나눠야 하는데, 나눗셈은 선형이 아닙니다. Gaussian은 선형 변환을 거치면 다시 Gaussian이 되지만 비선형 변환을 거치면 그렇지 않습니다. 화면에 맺힌 모양이 Gaussian이 아니면 covariance 하나로 적을 수 없고 픽셀 값을 구하는 식도 복잡해집니다.

그래서 근사를 하게 되는데요, Jacobian은 한 점 근처에서 함수를 가장 비슷하게 흉내 내는 선형 함수입니다. 곡선을 크게 확대하면 접선과 구별되지 않는 것과 같습니다. Projection을 Gaussian의 중심에서 Jacobian으로 바꾸면 선형 변환이 되고 화면에서도 Gaussian으로 남습니다. 이 방법은 EWA volume splatting<d-cite key="zwicker2001ewa"></d-cite> 논문을 기반으로 하고 있습니다.

카메라 좌표계에서 Gaussian의 중심이 $$(X, Y, Z)$$에 있고 초점 거리가 $$f_x, f_y$$라면, 화면에 맺힌 Gaussian의 covariance는 다음과 같습니다.

$$
\Sigma_{2D} = J W \Sigma W^\top J^\top,
\qquad
J =
\begin{bmatrix}
f_x / Z & 0 & -f_x X / Z^2 \\
0 & f_y / Z & -f_y Y / Z^2
\end{bmatrix}
$$

이 식은 안쪽부터 읽으면 이해하기 쉽습니다. $$W$$는 world 좌표계에서 카메라 좌표계로 변환하는 회전 행렬이므로, $$W \Sigma W^\top$$는 카메라에서 바라본 covariance입니다. 평행이동은 모양을 바꾸지 않으므로 식에 포함되지 않습니다. $$J$$는 카메라 좌표를 픽셀 좌표로 변환하는 projection의 Jacobian입니다. $$f_x / Z$$와 $$f_y / Z$$는 멀리 있을수록 작게 보인다는 것을 나타내고, 셋째 열은 깊이가 바뀔 때 화면에서 위치가 얼마나 이동하는지를 나타냅니다. 결과적으로 화면 위의 타원을 나타내는 $$2 \times 2$$ 행렬을 얻을 수 있습니다.

공식 구현에서는 $$\Sigma_{2D}$$의 두 대각 성분에 0.3을 더해서, 아주 작은 Gaussian도 한 픽셀 정도의 크기를 가지도록 합니다.

이 근사가 얼마나 정확한지는 직접 계산해 볼 수 있습니다. 카메라 좌표계에서 중심을 $$\mu = (X, Y, Z)$$, 중심에서 벗어난 정도를 $$\Delta = (\Delta x, \Delta y, \Delta z)$$라고 하고, 화면의 가로축만 보겠습니다.

$$
\begin{aligned}
f_x \frac{X + \Delta x}{Z + \Delta z} - f_x \frac{X}{Z}
&= f_x \frac{Z \Delta x - X \Delta z}{Z (Z + \Delta z)} \\
&= \frac{Z}{Z + \Delta z} \left( \frac{f_x}{Z} \Delta x - \frac{f_x X}{Z^2} \Delta z \right)
\end{aligned}
$$

괄호 안은 $$J \Delta$$의 첫째 성분과 같습니다. 세로축도 동일하게 계산되므로, projection을 $$\pi$$라고 하면 실제 투영과 근사 투영의 관계는 다음과 같습니다.

$$
\pi(\mu + \Delta) - \pi(\mu) = \frac{1}{1 + \Delta z / Z} \, J \Delta
$$

즉, 근사 투영은 방향은 정확하지만 중심에서의 거리가 실제와 다르고, 실제 거리는 근사한 거리의 $$1 / (1 + \Delta z / Z)$$배입니다. 여기서 $$\Delta z$$는 중심보다 얼마나 뒤에 있는지를 나타냅니다. 따라서 깊이 방향의 두께 $$\sigma_z$$가 $$Z$$에 비해 작으면 이 값이 1에 가까워지고 오차도 작아집니다. $$\sigma_z = 0$$이면 화면과 평행한 납작한 Gaussian이 되는데, 이때는 Gaussian이 아무리 커도 오차가 0입니다.

반면, 카메라에 아주 가깝거나 깊이 방향으로 긴 Gaussian은 오차가 커집니다. Figure 6의 처음 상태는 $$\sigma_z / Z$$가 0.09밖에 되지 않지만, 중심에서의 거리를 비교해 보면 $$3\sigma$$ 앞쪽 점은 근사의 1.36배, 뒤쪽 점은 0.79배인 위치에 투영됩니다.

<figure class="l-body gs-fig" id="fig-projection">
  <figcaption><b>Figure 6</b> 같은 Gaussian(\(3\sigma\))을 실제로 투영한 결과와 Jacobian으로 근사한 결과입니다. 실제 광선은 카메라 한 점으로 모이지만, 근사에서는 모든 광선이 중심을 지나는 광선과 평행하다고 봅니다. 그래서 \(\sigma_z / Z\)가 커질수록 두 윤곽선의 차이가 커지고, \(\sigma_z = 0\)이면 정확히 겹칩니다.</figcaption>
  <script src="{{ '/assets/figures/3d-gaussian-splatting/projection.js' | relative_url | bust_file_cache }}"></script>
</figure>

### Alpha Compositing

이제 화면에는 여러 개의 2차원 Gaussian이 겹쳐 있는데요, 이 Gaussian들을 합성하면 픽셀 하나의 색을 구할 수 있습니다. 픽셀 $$p$$에 영향을 주는 Gaussian $$N$$개를 가까운 순서대로 $$i = 0, \dots, N-1$$이라고 하겠습니다.

$$
\alpha_i = o_i \exp\left( -\frac{d_i^2}{2} \right),
\qquad
d_i^2 = (p - \mu_i)^\top \Sigma_{2D,i}^{-1} (p - \mu_i)
$$

$$o_i$$는 Gaussian의 opacity이고, $$\mu_i$$는 화면에 투영된 중심입니다. $$d_i$$는 픽셀이 중심에서 몇 $$\sigma$$만큼 떨어져 있는지를 나타내는 거리(Mahalanobis distance)입니다. $$\alpha_i$$는 $$i$$번째 Gaussian이 이 픽셀에서 빛을 가리는 비율로, 중심에서는 $$o_i$$와 같고 멀어질수록 0에 가까워집니다.

앞에 있는 Gaussian부터 차례로 계산할 때, $$i$$번째 Gaussian에 도달하기 전까지 남은 빛의 비율을 $$T_i$$라고 하겠습니다. 처음에는 1이고, Gaussian을 하나 지날 때마다 $$1 - \alpha_i$$배로 줄어듭니다. $$i$$번째 Gaussian이 픽셀의 색에 기여하는 비율(weight) $$w_i$$는 남은 빛 $$T_i$$에 $$\alpha_i$$를 곱한 값입니다.

$$
w_i = \alpha_i T_i,
\qquad
T_0 = 1,
\qquad
T_{i+1} = T_i (1 - \alpha_i)
$$

마지막으로 각 Gaussian의 색에 $$w_i$$를 곱해서 모두 더하고, 끝까지 남은 $$T_N$$만큼 배경색 $$c_{\text{bg}}$$를 더하면 픽셀의 색 $$C$$를 구할 수 있습니다.

$$
C = \sum_{i=0}^{N-1} w_i c_i + T_N \, c_{\text{bg}}
$$

예를 들어 $$\alpha$$가 0.5인 Gaussian 두 개가 겹쳐 있다면, 앞의 Gaussian은 0.5만큼 기여하고 뒤의 Gaussian은 남은 빛의 절반인 0.25만큼 기여합니다. 배경에는 0.25가 남습니다. 즉, 불투명도가 같더라도 앞에 있는 Gaussian이 두 배로 기여합니다.

**그러므로, Gaussian을 깊이 순서대로 정렬해야 합니다.** $$T_i$$는 앞에 있는 Gaussian들로 정해지므로, 순서를 바꾸면 $$w_i$$가 바뀌고 픽셀의 색도 달라집니다. 가까운 Gaussian부터 계산하면 계산을 일찍 끝낼 수 있다는 장점도 있습니다. $$T_i$$가 0에 가까워지면 뒤쪽의 Gaussian은 거의 보이지 않으므로, 공식 구현에서는 $$T_i$$가 0.0001보다 작아지면 계산을 멈춥니다.

NeRF도 광선 위의 점들을 같은 식으로 합성합니다. 즉, 두 방법은 이미지를 만드는 식은 같지만 합성할 대상을 찾는 방법이 다르다고 볼 수 있습니다.

<figure class="l-body gs-fig" id="fig-compositing">
  <figcaption><b>Figure 7</b> 세 Gaussian은 A, B, C 순서로 가깝습니다. 계산 순서를 바꾸면 \(T_i\)가 달라져서, 같은 Gaussian이라도 픽셀의 색이 달라집니다. 오른쪽 띠의 높이가 \(w_i\)이고, 배경에 남은 \(T_3\)까지 모두 더하면 1입니다. 픽셀은 드래그해서 옮길 수 있습니다.</figcaption>
  <script src="{{ '/assets/figures/3d-gaussian-splatting/compositing.js' | relative_url | bust_file_cache }}"></script>
</figure>

### Tile Rasterisation

앞 절의 계산을 그대로 하려면 픽셀마다 모든 Gaussian의 $$\alpha$$를 구하고 깊이 순서대로 정렬해야 합니다. 1080p 화면에는 픽셀이 약 200만 개 있고 논문의 장면들은 Gaussian이 100만~500만 개이므로, 이미지 한 장을 렌더링할 때 $$\alpha$$를 조 단위로 계산해야 합니다. 하지만 대부분의 Gaussian은 해당 픽셀에 영향을 주지 않습니다.

3DGS는 이러한 불필요한 계산을 줄이기 위하여 화면을 $$16 \times 16$$ 픽셀 크기의 tile로 나눕니다.

1. **나누기.** Gaussian마다 화면에서 차지하는 정사각형을 구하고, 이 정사각형과 겹치는 tile마다 복사본을 하나씩 만듭니다. 정사각형 한 변의 절반은 긴 축의 $$3\sigma$$입니다.
2. **정렬하기.** 복사본마다 64비트 키를 붙이고 전체를 한꺼번에 정렬합니다. 키의 상위 32비트에는 tile 번호를, 하위 32비트에는 깊이를 저장합니다.
3. **칠하기.** Tile마다 해당하는 목록만 읽습니다. Tile 안의 픽셀들은 이 목록을 앞에서부터 읽으면서 앞 절의 식대로 색을 더합니다.

두 번째 단계의 키를 사용하면 정렬을 한 번만 해도 됩니다. 키를 숫자로 비교하면 상위 비트에 있는 tile 번호가 먼저 비교되고, tile이 같을 때만 깊이가 비교됩니다. 그러므로, 이 키로 GPU radix sort를 한 번 수행하면 모든 tile의 목록을 동시에 얻을 수 있습니다. 정렬된 배열에서 tile 번호가 바뀌는 위치를 찾으면 각 tile의 구간도 알 수 있습니다.

반면, 이 방법으로 구한 순서가 항상 정확하지는 않습니다. 한 tile 안의 픽셀은 모두 같은 순서를 사용하고, 그 순서는 Gaussian의 **중심** 깊이로 정해집니다. 크고 비스듬한 Gaussian 두 개가 엇갈려 있으면 일부 픽셀에서는 앞뒤 순서가 실제와 다를 수 있습니다. 시점을 움직이다가 두 중심의 깊이 순서가 바뀌면 색이 갑자기 변하는데, 이를 popping이라고 합니다. Gaussian이 픽셀만큼 작아지면 이런 오차는 거의 보이지 않습니다.

<figure class="l-body gs-fig" id="fig-tiles">
  <figcaption><b>Figure 8</b> 점선 정사각형과 겹치는 tile마다 Gaussian이 하나씩 복제됩니다. 키의 앞자리가 tile 번호, 뒷자리가 깊이이므로, 한 번만 정렬해도 같은 tile끼리 모이고 그 안에서는 가까운 순서가 됩니다. 깊이를 조금씩 바꾸면 어느 순간 순서가 바뀌는데, 시점을 움직일 때 이런 일이 생기면 tile 안의 색이 한꺼번에 변합니다(popping). Gaussian은 이름표를 드래그해서 옮기고, tile은 눌러서 고를 수 있습니다.</figcaption>
  <script src="{{ '/assets/figures/3d-gaussian-splatting/tiles.js' | relative_url | bust_file_cache }}"></script>
</figure>

### Backward Pass의 메모리 절약

파라미터를 학습하기 위해서는 렌더링 과정의 gradient를 구해야 하는데요, 이때 어떤 값이 필요한지 먼저 보겠습니다. $$i$$번째 Gaussian부터 그 뒤쪽만 합성한 색을 $$C_i$$라고 하면, 픽셀의 색은 $$C = C_0$$입니다.

$$
C_i = \alpha_i c_i + (1 - \alpha_i) \, C_{i+1},
\qquad
C_N = c_{\text{bg}}
$$

이 식을 이용하면 gradient를 다음과 같이 쓸 수 있습니다.

$$
\frac{\partial C}{\partial c_i} = \alpha_i T_i,
\qquad
\frac{\partial C}{\partial \alpha_i} = T_i \, (c_i - C_{i+1})
$$

두 번째 식은 $$i$$번째 Gaussian이 조금 더 불투명해질 때 뒤에서 오는 색 $$C_{i+1}$$은 줄어들고 자신의 색 $$c_i$$는 늘어난다는 것을 의미합니다. 이 변화는 앞의 Gaussian들을 지나고 남은 빛 $$T_i$$만큼만 픽셀에 반영됩니다.

이 식들을 계산하려면 픽셀마다 겹친 모든 Gaussian의 $$\alpha_i$$, $$T_i$$, $$C_{i+1}$$이 필요합니다. Forward pass에서 전부 저장해 두는 것이 가장 간단하지만, 메모리를 많이 사용하게 됩니다. 1080p에서 픽셀마다 평균 100개가 겹친다고 하면 $$T_i$$만 저장해도 약 830MB입니다. 또한, 픽셀마다 겹치는 개수가 다르므로 메모리를 미리 할당하기도 어렵습니다.

그래서 공식 구현에서는 이 값들을 저장하는 대신 다시 계산합니다. 정렬된 tile 목록은 이미 있으므로 재사용하고, 픽셀마다 **마지막에 남은 빛 $$T_N$$과 마지막으로 기여한 Gaussian의 번호**만 저장합니다. Backward pass에서는 이 번호부터 목록을 거꾸로 읽습니다. $$\alpha_i$$는 파라미터로 다시 계산하고, $$T_i$$는 정의를 거꾸로 적용하여 복원할 수 있습니다.

$$
T_i = \frac{T_{i+1}}{1 - \alpha_i}
$$

$$C_{i+1}$$은 뒤에서부터 합성한 색이므로, 목록을 거꾸로 읽으면서 함께 계산할 수 있습니다. 즉, 목록을 한 번만 읽으면 필요한 값을 모두 구할 수 있습니다. 픽셀마다 두 값만 저장하므로, 1080p에서 저장할 양은 약 17MB입니다.

다만 $$1 - \alpha_i$$로 나누기 때문에, $$\alpha_i$$가 1이면 문제가 생길 수 있습니다. 공식 구현에서는 $$\alpha_i$$를 최대 0.99로 제한해서 0으로 나누는 것을 방지합니다. Figure 9에서 제한을 끄고 $$\alpha$$ 하나를 1로 올리면 $$T_i$$를 복원할 수 없게 되는 것을 볼 수 있습니다.

<figure class="l-body gs-fig" id="fig-backward">
  <figcaption><b>Figure 9</b> 픽셀 하나에 Gaussian 네 개가 겹쳐 있을 때 두 방법을 비교합니다. 왼쪽은 \(T_i\)를 모두 저장하고, 오른쪽은 마지막 \(T_4\)와 번호만 저장한 뒤 나눗셈으로 복원합니다. 두 방법의 gradient는 같습니다. \(\partial C / \partial \alpha_i\)의 막대는 차례로 R, G, B 채널의 값이고, 선보다 위가 양수입니다.</figcaption>
  <script src="{{ '/assets/figures/3d-gaussian-splatting/backward.js' | relative_url | bust_file_cache }}"></script>
</figure>

### Loss

렌더링한 이미지와 사진을 비교하는 loss function은 두 항으로 이루어져 있고, $$\lambda$$로 두 항의 비중을 정합니다.

$$
\mathcal{L} = (1 - \lambda) \mathcal{L}_1 + \lambda \mathcal{L}_{\text{D-SSIM}},
\qquad
\lambda = 0.2
$$

$$\mathcal{L}_1$$은 픽셀마다 색 차이의 절댓값을 구해서 평균한 값으로, 전체적인 색과 밝기를 맞추는 역할을 합니다. 다만 픽셀을 하나씩 따로 비교하기 때문에, 무늬가 흐려진 결과에서도 loss가 크게 나오지 않을 수 있습니다.

이 문제를 보완하기 위하여 $$\mathcal{L}_{\text{D-SSIM}}$$을 함께 사용합니다. SSIM<d-cite key="wang2004ssim"></d-cite>은 작은 window 안에서 밝기, 대비, 구조를 함께 비교하는 지표로, 무늬나 윤곽이 흐려지면 값이 작아집니다. 두 이미지가 같을 때 가장 큰 값인 1이 되므로, loss로 사용하려면 값을 뒤집어야 합니다. 공식 구현에서는 $$11 \times 11$$ 픽셀 window로 SSIM을 구하고, $$1 - \text{SSIM}$$을 이 항의 값으로 사용합니다.

### Densification

SfM으로 얻은 점은 듬성듬성하고, feature를 찾기 어려운 무늬 없는 벽에는 점이 거의 없습니다. 그런데 gradient descent는 이미 있는 Gaussian을 고칠 뿐 새로운 Gaussian을 만들지는 못하므로, 처음에 비어 있던 곳은 근처의 Gaussian이 커져서 그 자리를 덮게 됩니다. 이 문제를 해결하기 위하여 3DGS는 학습 중에 Gaussian의 개수를 늘리고 줄입니다.

Gaussian이 더 필요한 위치는 gradient를 기준으로 정합니다. 장면이 아직 제대로 표현되지 않은 곳에서는 loss를 줄이기 위하여 Gaussian의 위치를 크게 움직이려고 할 것이라는 직관에 기반한 방법입니다. 화면에 투영된 중심 위치에 대한 gradient의 크기를 iteration마다 모아 평균을 구하고, 이 값이 0.0002 이상인 Gaussian을 고릅니다. 고른 Gaussian은 크기에 따라 다음과 같이 늘립니다.

- **Clone.** 작은 Gaussian은 그 자리를 덮기에 부족하다고 보고, 똑같은 Gaussian을 하나 더 만듭니다.
- **Split.** 큰 Gaussian은 세밀한 부분을 표현하지 못하고 있다고 보고, 둘로 나눕니다. 새로운 위치는 원래 Gaussian을 확률분포로 사용하여 뽑고, scale은 1.6으로 나눕니다.

크기는 긴 축의 $$\sigma$$가 장면 크기의 1%를 넘는지로 구분합니다. 여기서 장면 크기는 카메라들이 퍼져 있는 범위로 구한 값입니다. 논문에서는 clone한 Gaussian을 gradient 방향으로 옮긴다고 설명하지만, 공식 구현에서는 같은 자리에 그대로 둡니다. Figure 10에서는 구분하기 쉽도록 논문의 설명을 따랐습니다.

Gaussian을 늘리기만 하면 개수가 계속 증가하므로, 개수를 줄이는 방법도 필요합니다.

- **Pruning.** Opacity가 0.005보다 낮아서 거의 투명한 Gaussian을 제거합니다. 학습이 3,000번을 넘으면 지나치게 큰 Gaussian도 함께 제거합니다.
- **Opacity reset.** 3,000번마다 모든 Gaussian의 opacity를 0.01 이하로 낮춥니다. 필요한 Gaussian은 학습하면서 opacity가 다시 높아지지만, 카메라 앞에 떠 있는 불필요한 Gaussian(floater)은 opacity가 낮은 상태로 남아 pruning에서 제거됩니다.

공식 구현에서는 500번째부터 15,000번째 iteration까지 100번마다 이 과정을 반복하고, 나머지 절반은 개수를 고정한 채 파라미터만 학습합니다.

Figure 10에서 재생을 누르면 두 경우를 비교할 수 있습니다. Densification이 없으면 Gaussian이 4개뿐이므로 오차가 0.12 근처에서 더 줄지 않지만, densification이 있으면 55개까지 늘어나면서 오차가 0.03까지 줄어듭니다. 중간에 Opacity reset을 누르면 오차가 크게 증가했다가 다시 감소하는 모습도 볼 수 있습니다.

<figure class="l-body gs-fig" id="fig-densification">
  <figcaption><b>Figure 10</b> 같은 Gaussian 4개에서 시작해서 열쇠 모양을 학습합니다. 100번마다 위치 gradient가 큰 Gaussian을 골라 작은 것은 clone, 큰 것은 split하고, opacity가 0.005보다 낮은 것은 제거합니다. 타원은 \(1\sigma\)입니다. 브라우저에서 학습하는 2차원 예시이므로, 반복 횟수와 gradient 기준값은 공식 구현과 다릅니다.</figcaption>
  <script src="{{ '/assets/figures/3d-gaussian-splatting/densification.js' | relative_url | bust_file_cache }}"></script>
</figure>

실제 장면에서도 Gaussian이 고르게 퍼져 있지 않다는 것을 확인할 수 있습니다. Figure 1을 중심점으로 바꿔 보면, 상자의 글자와 모서리에는 점이 많지만 무늬가 없는 파란 면은 더 큰 Gaussian이 덮고 있어서 점이 적습니다. SfM의 점은 무늬가 많은 곳에서 잘 잡히고, densification도 오차가 남은 곳에 Gaussian을 늘리기 때문입니다.

## 한계와 정리

3DGS는 렌더링이 빠르다는 장점이 있는 반면, 다음과 같은 한계도 있습니다.

- **저장 용량.** Gaussian 하나는 59개의 파라미터로 이루어져 있으므로, 32비트로 저장하면 236바이트입니다. 300만 개면 약 700MB입니다. 논문에서 보고한 모델 크기는 Mip-NeRF 360 데이터셋에서 평균 734MB로, 8.6MB인 Mip-NeRF 360보다 훨씬 큽니다. 큰 장면을 학습할 때는 GPU 메모리가 20GB 넘게 필요할 수도 있습니다.
- **Initialisation 의존.** SfM 점 없이 무작위로 initialisation을 해도 학습은 가능합니다. 하지만 논문의 실험에서는 배경의 품질이 떨어졌고, 사진이 부족한 곳에 제거되지 않는 floater가 더 많이 생겼습니다.
- **Popping.** 픽셀이 아닌 Gaussian 중심의 깊이로 정렬하기 때문에, 시점을 움직일 때 색이 갑자기 변할 수 있습니다.

지금까지의 내용을 정리하면 다음과 같습니다.

1. **표현.** 장면을 위치, 크기, 방향, opacity, 색을 가진 3D Gaussian의 목록으로 나타냅니다.
2. **렌더링.** Gaussian을 Jacobian으로 근사하여 화면에 투영하고, tile마다 가까운 순서로 정렬한 뒤 합성합니다.
3. **학습.** 렌더링이 미분 가능하므로, 사진과의 차이로 파라미터를 학습하고 densification으로 개수를 조절합니다.

package com.example.SARVAM_AI_HACK.service;

import com.example.SARVAM_AI_HACK.dto.common.PageResponse;
import com.example.SARVAM_AI_HACK.dto.requirement.RequirementRequest;
import com.example.SARVAM_AI_HACK.dto.requirement.RequirementResponse;
import com.example.SARVAM_AI_HACK.entity.Business;
import com.example.SARVAM_AI_HACK.entity.BuyerRequirement;
import com.example.SARVAM_AI_HACK.entity.RequirementStatus;
import com.example.SARVAM_AI_HACK.entity.User;
import com.example.SARVAM_AI_HACK.exception.BadRequestException;
import com.example.SARVAM_AI_HACK.exception.ConflictException;
import com.example.SARVAM_AI_HACK.exception.ForbiddenException;
import com.example.SARVAM_AI_HACK.exception.ResourceNotFoundException;
import com.example.SARVAM_AI_HACK.repository.BusinessRepository;
import com.example.SARVAM_AI_HACK.repository.RequirementRepository;
import com.example.SARVAM_AI_HACK.repository.UserRepository;
import com.example.SARVAM_AI_HACK.security.AuthenticatedUser;
import com.example.SARVAM_AI_HACK.validation.CoordinateValidator;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.annotation.Isolation;

import java.util.UUID;

@Service
@RequiredArgsConstructor
public class RequirementService {

    private static final int MAX_PAGE_SIZE = 50;

    private final RequirementRepository requirementRepository;
    private final BusinessRepository businessRepository;
    private final UserRepository userRepository;
    private final LiveUpdates live;
    private final MarketCalendar calendar;

    @Transactional
    public RequirementResponse createDraft(AuthenticatedUser principal, RequirementRequest request) {
        validatePricesAndCoords(request);

        Business business = businessRepository.findById(principal.businessId())
                .orElseThrow(() -> new ResourceNotFoundException("Business not found."));
        User user = userRepository.findById(principal.id())
                .orElseThrow(() -> new ResourceNotFoundException("User not found."));

        BuyerRequirement requirement = new BuyerRequirement();
        var dates = BusinessDates.create(calendar.clock(), request.requiredFrom(), request.requiredBy());
        requirement.setRequiredFrom(dates.start());
        requirement.setRequiredBy(dates.end());
        requirement.setBusiness(business);
        requirement.setCreatedBy(user);
        applyFields(requirement, request);
        requirement.setStatus(RequirementStatus.DRAFT);

        requirement = requirementRepository.save(requirement);
        requirementRepository.flush();
        live.requirement(requirement);
        return response(requirement);
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public PageResponse<RequirementResponse> getMyRequirements(
            AuthenticatedUser principal,
            int page,
            int size,
            java.util.Map<String,String> filters) {
        var filter = new InventoryQuery(filters, InventoryQuery.Kind.REQUIREMENT, calendar);
        Pageable pageable = PageRequest.of(Math.max(0,page), clampSize(size), filter.order());
        var result = requirementRepository.findAll(filter.filter(principal.businessId()), pageable);
        return new PageResponse<>(RequirementDemand.responses(calendar.day(), requirementRepository, result.getContent()),
                result.getNumber(), result.getSize(), result.getTotalElements());
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public RequirementResponse getRequirement(UUID id, AuthenticatedUser principal) {
        return response(findOwnedRequirement(id, principal, false));
    }

    @Transactional
    public RequirementResponse updateRequirement(
            UUID id,
            AuthenticatedUser principal,
            RequirementRequest request
    ) {
        BuyerRequirement requirement = findOwnedRequirement(id, principal, true);
        if (requirement.getStatus() == RequirementStatus.CLOSED) {
            throw new ConflictException("Closed requirements cannot be edited.");
        }
        validatePricesAndCoords(request);
        if ((request.expectedUpdatedAt() != null || request.requiredFrom() != null || request.requiredBy() != null)
                && !requirement.getUpdatedAt().equals(request.expectedUpdatedAt())) {
            throw new ConflictException("Requirement changed. Review the current details before saving.");
        }
        var dates = new BusinessDates(requirement.getRequiredFrom(), requirement.getRequiredBy()).edit(request.requiredFrom(), request.requiredBy());
        requirement.setRequiredFrom(dates.start());
        requirement.setRequiredBy(dates.end());
        var demand = RequirementDemand.load(requirementRepository, requirement);
        if (demand.locked() && (request.category() != requirement.getCategory() || request.unit() != requirement.getUnit()
                || !MatchingService.normalizeMaterial(request.material()).equals(MatchingService.normalizeMaterial(requirement.getMaterial())))) {
            throw new ConflictException("Material, category and unit are fixed after a linked offer.");
        }
        if (request.quantity().compareTo(demand.confirmed().add(demand.completed())) < 0) {
            throw new ConflictException("Quantity cannot be lower than confirmed and completed demand.");
        }
        applyFields(requirement, request);
        requirement = requirementRepository.save(requirement);
        requirementRepository.flush();
        live.requirement(requirement);
        return response(requirement);
    }

    @Transactional
    public RequirementResponse publishRequirement(UUID id, AuthenticatedUser principal) {
        BuyerRequirement requirement = findOwnedRequirement(id, principal, true);
        if (requirement.getStatus() != RequirementStatus.DRAFT) {
            throw new ConflictException("Only draft requirements can be published.");
        }
        new BusinessDates(requirement.getRequiredFrom(), requirement.getRequiredBy()).checkPublish(calendar.clock());
        MaterialPolicy.check(requirement.getMaterial(), requirement.getDescription());
        requirement.setStatus(RequirementStatus.ACTIVE);
        requirement = requirementRepository.save(requirement);
        requirementRepository.flush();
        live.requirement(requirement);
        return response(requirement);
    }

    @Transactional
    public RequirementResponse closeRequirement(UUID id, AuthenticatedUser principal) {
        BuyerRequirement requirement = findOwnedRequirement(id, principal, true);
        if (requirement.getStatus() == RequirementStatus.CLOSED) {
            throw new ConflictException("This requirement is already closed.");
        }
        requirement.setStatus(RequirementStatus.CLOSED);
        requirement = requirementRepository.save(requirement);
        requirementRepository.flush();
        live.requirement(requirement);
        return response(requirement);
    }

    private void validatePricesAndCoords(RequirementRequest request) {
        if (request.maxPrice().compareTo(request.minPrice()) < 0) {
            throw new BadRequestException("Maximum price must be greater than or equal to minimum price.");
        }
        CoordinateValidator.validatePair(request.latitude(), request.longitude());
    }

    private void applyFields(BuyerRequirement requirement, RequirementRequest request) {
        MaterialPolicy.check(request.material(), request.description());
        requirement.setCategory(request.category());
        requirement.setMaterial(request.material().trim());
        requirement.setUnit(request.unit());
        requirement.setQuantity(request.quantity());
        requirement.setMinimumQuality(request.minimumQuality());
        requirement.setMinPrice(request.minPrice());
        requirement.setMaxPrice(request.maxPrice());
        requirement.setLocation(request.location().trim());
        requirement.setLatitude(request.latitude());
        requirement.setLongitude(request.longitude());
        String desc = request.description();
        requirement.setDescription(desc == null || desc.trim().isEmpty() ? null : desc.trim());
    }

    private RequirementResponse response(BuyerRequirement r) {
        return RequirementDemand.load(requirementRepository, r).response(calendar.day(), r);
    }

    private BuyerRequirement findOwnedRequirement(UUID id, AuthenticatedUser principal, boolean lock) {
        BuyerRequirement requirement = (lock ? requirementRepository.findForUpdate(id) : requirementRepository.findById(id))
                .orElseThrow(() -> new ResourceNotFoundException("Requirement not found."));
        if (!requirement.getBusiness().getId().equals(principal.businessId())) {
            throw new ForbiddenException("You do not have permission to access this requirement.");
        }
        return requirement;
    }

    private int clampSize(int size) {
        if (size <= 0) return 12;
        return Math.min(size, MAX_PAGE_SIZE);
    }
}
